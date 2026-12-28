import Foundation
import CryptoKit

extension URL {
    func fileSize() throws -> Int { try resourceValues(forKeys:[.fileSizeKey]).fileSize ?? 0 }
    func sha256() throws -> String {
        let input = try FileHandle(forReadingFrom:self)
        defer { try? input.close() }
        var digest = SHA256()
        while let data = try input.read(upToCount:262144), !data.isEmpty { digest.update(data:data) }
        return digest.finalize().map { String(format:"%02x",$0) }.joined()
    }
}

// Account serializes Home transfers. Cache verified immutable files for this login only.
final class HomeConnection {
    var token: String?
    var expires: TimeInterval = 0
    private var revoke: URLRequest?
    private var verified = [URL:(Date,Int,String)]()
    func begin(_ key: String, until: TimeInterval, revoke: URLRequest) {
        token = key; expires = until; self.revoke = revoke
    }
    func reset() {
        if let revoke { PrivateHTTP.session.dataTask(with:revoke).resume() }
        token = nil; revoke = nil; expires = 0; verified.removeAll()
    }
    func hash(_ file: URL) throws -> String {
        let attrs = try file.resourceValues(forKeys:[.fileSizeKey,.contentModificationDateKey])
        guard let date = attrs.contentModificationDate,let size = attrs.fileSize else { return try file.sha256() }
        if let cached = verified[file], cached.0 == date, cached.1 == size { return cached.2 }
        let result = try file.sha256()
        verified[file] = (date,size,result)
        return result
    }
}

private final class TransferProgress: NSObject, URLSessionDownloadDelegate, @unchecked Sendable {
    let report: (Bool,Int64,Int64)->Void
    init(_ report:@escaping (Bool,Int64,Int64)->Void){ self.report = report }
    func urlSession(_ session: URLSession,task: URLSessionTask,willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,completionHandler: @escaping (URLRequest?)->Void){completionHandler(nil)}
    func urlSession(_ session:URLSession,task:URLSessionTask,didSendBodyData bytesSent:Int64,
                    totalBytesSent:Int64,totalBytesExpectedToSend:Int64){report(true,totalBytesSent,totalBytesExpectedToSend)}
    func urlSession(_ session:URLSession,downloadTask:URLSessionDownloadTask,didWriteData bytesWritten:Int64,
                    totalBytesWritten:Int64,totalBytesExpectedToWrite:Int64){report(false,totalBytesWritten,totalBytesExpectedToWrite)}
    func urlSession(_ session:URLSession,downloadTask:URLSessionDownloadTask,didFinishDownloadingTo location:URL){}
}

struct Library {
    let owner: String
    let folder: URL
    init(owner: String) throws {
        guard owner.matches("[a-f0-9]{64}") else { throw DriftError("Sign in first.") }
        self.owner = owner
        folder = support.appendingPathComponent("Library").appendingPathComponent(owner)
        try files.createDirectory(at:folder,withIntermediateDirectories:true)
    }
    func file(_ name: String) throws -> URL {
        guard name.matches("[a-f0-9]{32}\\.(mp3|mp4)") else { throw DriftError("Invalid mix name.") }
        return folder.appendingPathComponent(name)
    }
    func list() throws -> [Message] {
        var result = [Message]()
        for entry in try files.contentsOfDirectory(at:folder,includingPropertiesForKeys:nil) where entry.pathExtension == "meta" {
            guard let data = try? Data(contentsOf:entry),let meta = try? JSONSerialization.jsonObject(with:data) as? Message,
                let url = try? file(meta.text("file")), entry == url.appendingPathExtension("meta"),
                let size = try? url.fileSize(),size > 0 else { continue }
            var item = meta;item["size"] = size
            result.append(item)
        }
        return result.sorted { $0.number("created") > $1.number("created") }
    }
    func validate(_ item: Message) throws -> URL {
        let url = try file(item.text("file"))
        guard url.pathExtension == item.text("format"),(0...7).contains(item.number("visual")),
              item.text("name").utf16.count <= 260,(1...4294967296).contains(item.number("size")),
              item.real("seconds") > 0,item.real("seconds") <= 2500 else { throw DriftError("Invalid mix metadata.") }
        return url
    }
    func accept(_ temp: URL, meta: Message) throws {
        let url = try validate(meta)
        guard try temp.fileSize() == meta.number("size") else { throw DriftError("Incomplete transfer.") }
        let data = try JSONSerialization.data(withJSONObject:meta)
        try files.moveItem(at:temp,to:url)
        do { try data.write(to:url.appendingPathExtension("meta"),options:.atomic) }
        catch { try? files.removeItem(at:url); throw error }
    }
    func save(_ source: URL,title: String,details: Message) throws {
        let name = UUID().uuidString.lowercased().replacingOccurrences(of:"-",with:"")+"."+source.pathExtension
        let metadata: Message = ["file":name,"format":source.pathExtension,"name":title,"size":try source.fileSize(),
            "visual":details.number("visual"),"seconds":details.real("seconds"),"created":Int(Date().timeIntervalSince1970*1000)]
        try accept(source,meta:metadata)
    }
    func home(_ origin: String,bearer: String,transfer: Bool,connection: HomeConnection,
              change:Message?,report:@escaping (Bool,Int64,Int64)->Void) async throws -> Any {
        func request(_ path: String,_ method: String,_ credential: String) -> URLRequest {
            var req = URLRequest(url:URL(string:origin+"/v1/"+path)!)
            if path == "session" { req.timeoutInterval = 15 }
            req.httpMethod = method
            req.setValue("Bearer "+credential,forHTTPHeaderField:"Authorization")
            req.setValue("identity",forHTTPHeaderField:"Accept-Encoding")
            return req
        }
        if connection.token == nil || connection.expires <= Date().timeIntervalSince1970 + 60 {
            connection.reset()
            let response = try await PrivateHTTP.json(request("session","POST",bearer))
            let value = response.text("session")
            guard value.matches("[a-zA-Z0-9_-]{43}") else { throw DriftError("Invalid Drift Home session.") }
            connection.begin(value,until:response.real("expires") / 1000,revoke:request("session","DELETE",value))
        }
        guard let token = connection.token else { throw DriftError("No session.") }
        if let change {
            guard change.text("file").matches("[a-f0-9]{32}"),change.text("data").utf8.count<6000 else { throw DriftError("Invalid library action.") }
            var req = request("workspace","POST",token)
            req.setValue("iOS/"+change.text("file"),forHTTPHeaderField:"X-Drift-Device")
            req.setValue(Data(change.text("data").utf8).base64EncodedString(),forHTTPHeaderField:"X-Drift-Change")
            return try await PrivateHTTP.json(req)
        }
        if !transfer { return "Account linked to Drift Home." }
        let index = try await PrivateHTTP.json(request("items","GET",token))
        guard let remote = index["items"] as? [Message] else { throw DriftError("Invalid Drift Home index.") }
        var existing = Set<String>()
        var sent = 0, received = 0
        let progress = TransferProgress(report)
        var removed = Set<String>()
        for old in index["deleted"] as? [Message] ?? [] {
            let name = old.text("file")
            let path = try file(name)
            removed.insert(name)
            if files.fileExists(atPath:path.path), try path.sha256() == old.text("sha256") {
                try files.removeItem(at:path)
                try? files.removeItem(at:path.appendingPathExtension("meta"))
            }
        }
        let local = try list()
        var tooLarge = false
        for item in remote {
            let dest = try validate(item)
            guard item.text("sha256").matches("[a-f0-9]{64}"),existing.insert(dest.lastPathComponent).inserted else { throw DriftError("Invalid library index.") }
        }
        for item in local where !existing.contains(item.text("file")) && !removed.contains(item.text("file")) {
            let source = try validate(item)
            guard item.number("size") <= index.number("maximum") else { tooLarge = true; continue }
            var req = request("items/"+source.lastPathComponent,"PUT",token)
            req.setValue("application/octet-stream",forHTTPHeaderField:"Content-Type")
            req.setValue(try connection.hash(source),forHTTPHeaderField:"X-Drift-SHA256")
            req.setValue(try JSONSerialization.data(withJSONObject:item).base64EncodedString(),forHTTPHeaderField:"X-Drift-Meta")
            report(true,0,Int64(item.number("size")))
            let (_,response) = try await PrivateHTTP.session.upload(for:req,fromFile:source,delegate:progress)
            if try PrivateHTTP.check(response) == 201 { sent += 1 }
        }
        for var item in remote {
            let dest = try validate(item), name = dest.lastPathComponent
            let digest = item.text("sha256")
            item.removeValue(forKey:"sha256")
            if files.fileExists(atPath:dest.path) {
                guard try connection.hash(dest) == digest else { throw DriftError("Conflicting files. Both copies were kept.") }
                continue
            }
            report(false,0,Int64(item.number("size")))
            let (download,response) = try await PrivateHTTP.session.download(for:request("items/"+name,"GET",token),delegate:progress)
            defer { try? files.removeItem(at:download) }
            _ = try PrivateHTTP.check(response)
            guard try download.sha256() == digest else { throw DriftError("Incomplete or damaged download.") }
            try accept(download,meta:item)
            received += 1
        }
        if tooLarge { throw DriftError("Mix exceeds the server limit.") }
        return "Synced · \(received) received · \(sent) sent"
    }
}
