import Foundation
import Network
import Security

typealias Pairing = DeviceVault
enum DeviceVault {
    private static func key(_ owner: String) -> [String:Any] {
        [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:(owner == "discord-session" ? "studio.drift.remix.auth" : "studio.drift.remix.pairing"),kSecAttrAccount as String:owner]
    }
    static func read(_ owner: String) -> String? {
        var query = key(owner)
        query[kSecReturnData as String] = true
        var value: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary,&value) == errSecSuccess,let data = value as? Data else { return nil }
        return String(data:data,encoding:.utf8)
    }
    static func remove(_ owner: String) throws {
        let status = SecItemDelete(key(owner) as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw DriftError("Unable to remove the stored credential.") }
    }
    static func save(_ owner: String,_ value: String) throws {
        var item = key(owner)
        let attrs = [kSecValueData as String:Data(value.utf8)]
        let updated = SecItemUpdate(item as CFDictionary,attrs as CFDictionary)
        if updated == errSecSuccess { return }
        item[kSecValueData as String] = Data(value.utf8)
        item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        guard updated == errSecItemNotFound, SecItemAdd(item as CFDictionary,nil) == errSecSuccess else {
            throw DriftError("Cannot save to the Keychain.")
        }
    }
}

// Implements Hub.cs framing. All blocking reads run on a background task.
// Only the paired self-signed certificate is an anchor, never a global TLS override.
final class LAN {
    private let connection: NWConnection
    private let queue = DispatchQueue(label:"Drift sync")
    private let unavailable = DriftError("Check the PC, local network access and pairing code, then try again.")
    private init(host: String, fingerprint: String) throws {
        let fields = host.split(separator:".",omittingEmptySubsequences:false)
        let octets = fields.compactMap { UInt8($0) }
        guard fields.count == 4, octets.count == 4,octets.map({String($0)}).joined(separator:".") == host,
              octets[0] == 10 || (octets[0] == 172 && (16...31).contains(octets[1])) || (octets[0] == 192 && octets[1] == 168),
              let addr = IPv4Address(host) else { throw DriftError("Enter your PC’s private IPv4 address.") }
        let tls = NWProtocolTLS.Options()
        sec_protocol_options_set_min_tls_protocol_version(tls.securityProtocolOptions,.TLSv12)
        sec_protocol_options_set_max_tls_protocol_version(tls.securityProtocolOptions,.TLSv12)
        sec_protocol_options_set_verify_block(tls.securityProtocolOptions,{ _, trust, complete in
            let peer = sec_trust_copy_ref(trust).takeRetainedValue()
            guard let chain = SecTrustCopyCertificateChain(peer) as? [SecCertificate], chain.count == 1,
                  let cert = chain.first,(SecCertificateCopyData(cert) as Data).hashText.hasPrefix(fingerprint),
                  SecTrustSetPolicies(peer,SecPolicyCreateBasicX509()) == errSecSuccess,
                  SecTrustSetAnchorCertificates(peer,[cert] as CFArray) == errSecSuccess,
                  SecTrustSetAnchorCertificatesOnly(peer,true) == errSecSuccess else { complete(false); return }
            SecTrustSetNetworkFetchAllowed(peer,false)
            complete(SecTrustEvaluateWithError(peer,nil))
        },queue)
        connection = NWConnection(host:.ipv4(addr),port:43829,using:NWParameters(tls:tls))
        let wait = DispatchSemaphore(value:0)
        connection.stateUpdateHandler = { state in
            switch state { case .ready,.failed,.cancelled: wait.signal(); default: break }
        }
        connection.start(queue:queue)
        guard wait.wait(timeout:.now()+15) == .success, case .ready = connection.state else { connection.cancel(); throw unavailable }
    }
    private func write(_ data: Data) throws {
        let wait = DispatchSemaphore(value:0)
        var ok = false
        connection.send(content:data,completion:.contentProcessed { error in ok = error == nil; wait.signal() })
        guard wait.wait(timeout:.now()+25) == .success,ok else { throw unavailable }
    }
    private func read(_ size: Int) throws -> Data {
        var result = Data()
        while result.count < size {
            let wait = DispatchSemaphore(value:0)
            var chunk: Data?
            connection.receive(minimumIncompleteLength:1,maximumLength:min(131072,size-result.count)) { data,_,_,_ in
                chunk = data; wait.signal()
            }
            guard wait.wait(timeout:.now()+25) == .success,let chunk,!chunk.isEmpty else { throw unavailable }
            result.append(chunk)
        }
        return result
    }
    private func send(_ message: Message) throws {
        let bytes = try JSONSerialization.data(withJSONObject:message)
        guard bytes.count <= 8192 else { throw unavailable }
        var length = UInt32(bytes.count).bigEndian
        try write(Data(bytes:&length,count:4) + bytes)
    }
    private func receive() throws -> Message {
        let size = try read(4).reduce(0) { ($0<<8) + Int($1) }
        guard (1...2097152).contains(size),let obj = try JSONSerialization.jsonObject(with:read(size)) as? Message,
              obj["error"] == nil else { throw unavailable }
        return obj
    }
    static func copy(_ library: Library,host: String,pin: String) throws -> String {
        let code = pin.isEmpty ? Pairing.read(library.owner) ?? "" : pin
        guard code.matches("[0-9a-f]{40}|[0-9a-f]{88}") else { throw DriftError("Enter the full code from Drift on Windows.") }
        let fingerprint = String(code.prefix(24))
        let client = try LAN(host:host,fingerprint:fingerprint)
        defer { client.connection.cancel() }
        try client.send(["op":"hello","owner":library.owner,"token":String(code.dropFirst(24))])
        let hello = try client.receive()
        guard hello.text("token").matches("[a-f0-9]{64}"),let remote = hello["items"] as? [Message] else { throw client.unavailable }
        try Pairing.save(library.owner,fingerprint+hello.text("token"))
        let local = try library.list()
        var existing = Set<String>()
        var sent = 0, received = 0
        for item in remote {
            let name = item.text("file"), dest = try library.file(name)
            guard existing.insert(name).inserted else { throw client.unavailable }
            if files.fileExists(atPath:dest.path) { continue }
            try client.send(["op":"get","file":name])
            let meta = try client.receive()
            guard try library.validate(meta) == dest else { throw client.unavailable }
            var left = meta.number("size")
            let available = try library.folder.resourceValues(forKeys:[.volumeAvailableCapacityKey]).volumeAvailableCapacity ?? 0
            guard left+16777216 < available else { throw DriftError("Not enough space to receive this mix.") }
            let tmp = temporary.appendingPathComponent(UUID().uuidString)
            defer { try? files.removeItem(at:tmp) }
            try Data().write(to:tmp)
            let output = try FileHandle(forWritingTo:tmp)
            defer { try? output.close() }
            while left > 0 {
                let data = try client.read(min(left,131072))
                try output.write(contentsOf:data)
                left -= data.count
            }
            try output.close()
            try library.accept(tmp,meta:meta)
            received += 1
        }
        for item in local where !existing.contains(item.text("file")) {
            try client.send(["op":"put","item":item])
            guard try client.receive()["needed"] as? Bool == true else { continue }
            let input = try FileHandle(forReadingFrom:library.validate(item))
            defer { try? input.close() }
            while let bytes = try input.read(upToCount:131072),!bytes.isEmpty { try client.write(bytes) }
            guard try client.receive()["ok"] as? Bool == true else { throw client.unavailable }
            sent += 1
        }
        try client.send(["op":"end"])
        return "Synced · \(received) received · \(sent) sent"
    }
}
