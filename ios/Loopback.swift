import Foundation
import Network
import UniformTypeIdentifiers

// WebKit needs a trustworthy HTTP origin for AudioWorklet and fetch. Each boot
// has its own random port and URL namespace. There is no filesystem fallback.
final class Loopback {
    let queue = DispatchQueue(label: "Drift loopback")
    private let listener: NWListener
    private let prefix = "/" + UUID().uuidString + "/"
    private var media = [String: URL]()
    private var origin = ""
    var callback: ((URLComponents) -> Bool)?
    private let oauth: Bool
    init(login: Bool = false) throws {
        oauth = login
        let tcp = NWParameters.tcp
        tcp.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: login ? 43827 : .any)
        listener = try NWListener(using: tcp)
    }
    func start(_ ready: @escaping (URL?) -> Void) {
        listener.newConnectionHandler = { [weak self] connection in
            guard let self else { connection.cancel(); return }
            connection.start(queue: self.queue)
            self.receive(connection, Data())
            self.queue.asyncAfter(deadline: .now()+60) { [weak connection] in connection?.cancel() }
        }
        listener.stateUpdateHandler = { [weak self] state in
            guard let self else { return }
            switch state {
            case .ready:
                guard let port = self.listener.port else { ready(nil); return }
                self.origin = "http://127.0.0.1:\(port.rawValue)"
                ready(URL(string: self.origin + self.prefix + "index.html"))
            case .failed: ready(nil)
            default: break
            }
        }
        listener.start(queue: queue)
    }
    func stop() { listener.cancel() }
    deinit { listener.cancel() }

    func expose(_ file: URL) -> String {
        queue.sync {
            let key = "media-" + UUID().uuidString + "." + file.pathExtension
            media[key] = file
            return origin + prefix + key
        }
    }
    func revoke() { queue.sync { media.removeAll() } }
    private func receive(_ c: NWConnection, _ old: Data) {
        c.receive(minimumIncompleteLength: 1, maximumLength: 16384) { [weak self] data, _, closed, error in
            guard let self, let data, error == nil else { c.cancel(); return }
            let bytes = old + data
            guard bytes.count <= 16384, let text = String(data: bytes, encoding: .utf8) else { c.cancel(); return }
            if !text.contains("\r\n\r\n") {
                if closed { c.cancel() } else { self.receive(c,bytes) }
                return
            }
            self.handle(text,c)
        }
    }
    private func reply(_ c: NWConnection, _ status: String, _ body: String = "") {
        let headers = "HTTP/1.1 \(status)\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: \(body.utf8.count)\r\nConnection: close\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\n\r\n"
        c.send(content: Data((headers + body).utf8), completion: .contentProcessed { _ in c.cancel() })
    }
    private func handle(_ text: String, _ c: NWConnection) {
        let lines = text.components(separatedBy: "\r\n")
        let request = lines[0].split(separator:" ")
        guard request.count == 3, request[0] == "GET" || request[0] == "HEAD",
              lines.contains(where: { $0.lowercased() == "host: "+origin.dropFirst(7) }) else {
            reply(c,"400 Bad Request"); return
        }
        let path = String(request[1])
        if oauth {
            guard request[0] == "GET", let url = URLComponents(string:path), url.path == "/callback",
                  callback?(url) == true else { reply(c,"400 Bad Request"); return }
            reply(c,"200 OK","Return to Drift. You can close this window.")
            return
        }
        guard path.hasPrefix(prefix) else { reply(c,"404 Not Found"); return }
        let key = String(path.dropFirst(prefix.count))
        guard key.range(of: #"^[A-Za-z0-9_-]+\.[A-Za-z0-9]+$"#,options:.regularExpression) != nil else {
            reply(c,"404 Not Found"); return
        }
        let file = media[key] ?? Bundle.main.bundleURL.appendingPathComponent("ui").appendingPathComponent(key)
        guard let handle = try? FileHandle(forReadingFrom:file), let length = try? handle.seekToEnd(), length > 0 else {
            reply(c,"404 Not Found"); return
        }
        var start: UInt64 = 0, end = length-1
        var status = "200 OK", contentRange = ""
        if let line = lines.first(where: { $0.lowercased().hasPrefix("range: bytes=") }) {
            let pair = line.dropFirst(13).split(separator:"-",omittingEmptySubsequences:false)
            guard pair.count == 2 else { reply(c,"416 Range Not Satisfiable"); return }
            if let first = UInt64(pair[0]) {
                start = first
                end = min(end, UInt64(pair[1]) ?? end)
            } else if let tail = UInt64(pair[1]) { start = length - min(tail,length) }
            guard start <= end else { reply(c,"416 Range Not Satisfiable"); return }
            status = "206 Partial Content"
            contentRange = "Content-Range: bytes \(start)-\(end)/\(length)\r\n"
        }
        let ext = file.pathExtension.lowercased()
        let mime = ["js":"application/javascript","woff2":"font/woff2","css":"text/css","html":"text/html","mp3":"audio/mpeg","wav":"audio/wav","mp4":"video/mp4"][ext] ?? UTType(filenameExtension: ext)?.preferredMIMEType ?? "application/octet-stream"
        let header = "HTTP/1.1 \(status)\r\nContent-Type: \(mime)\r\nContent-Length: \(end-start+1)\r\n\(contentRange)Accept-Ranges: bytes\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n"
        do { try handle.seek(toOffset:start) } catch { c.cancel(); return }
        let count = request[0] == "HEAD" ? 0 : end-start+1
        c.send(content:Data(header.utf8),completion:.contentProcessed { err in
            if err == nil { self.stream(c,handle,count) } else { c.cancel() }
        })
    }
    private func stream(_ c: NWConnection,_ h: FileHandle,_ left: UInt64) {
        guard left > 0, let data = try? h.read(upToCount: Int(min(left,262144))), !data.isEmpty else {
            try? h.close(); c.cancel(); return
        }
        let remaining = left-UInt64(data.count)
        c.send(content:data,completion:.contentProcessed { err in
            if err == nil { self.stream(c,h,remaining) } else { c.cancel() }
        })
    }
}
