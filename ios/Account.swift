import Foundation
import SafariServices
import CryptoKit
import Security

extension Data {
    var hashText: String { SHA256.hash(data:self).map { String(format:"%02x",$0) }.joined() }
    var url64: String {
        base64EncodedString().replacingOccurrences(of:"+",with:"-").replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:"=",with:"")
    }
}
extension String {
    func matches(_ pattern: String) -> Bool {
        range(of:"\\A(?:"+pattern+")\\z",options:.regularExpression) != nil
    }
}
func randomToken(_ count: Int) throws -> String {
    var bytes = [UInt8](repeating:0,count:count)
    guard SecRandomCopyBytes(kSecRandomDefault,count,&bytes) == errSecSuccess else { throw DriftError("Couldn’t start sign-in.") }
    return Data(bytes).url64
}
final class PrivateHTTP: NSObject, URLSessionTaskDelegate {
    static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.urlCache = nil
        config.timeoutIntervalForRequest = 45
        return URLSession(configuration:config,delegate:PrivateHTTP(),delegateQueue:nil)
    }()
    func urlSession(_ session: URLSession,task: URLSessionTask,willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,completionHandler: @escaping (URLRequest?)->Void) {
        completionHandler(nil)
    }
    static func check(_ response: URLResponse) throws -> Int {
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200...299).contains(code) else {
            if response.url?.path.hasPrefix("/v1/") == true {
                if code == 403 { throw DriftError("Account suspended. Contact the administrator.") }
                if code == 410 { throw DriftError("Account removed. Sign in again.") }
            }
            if code == 409 { throw DriftError("Library conflict. Reopen the library to try again.") }
            if code == 401 { throw DriftError("Your session expired. Sign in again.") }
            if [413,507].contains(code) { throw DriftError("Drift Home storage or file limit reached.") }
            throw DriftError("The service didn’t accept the request. Please try again.")
        }
        return code
    }
    static func json(_ request: URLRequest) async throws -> Message {
        let (file,response) = try await session.download(for:request)
        defer { try? files.removeItem(at:file) }
        _ = try check(response)
        guard try file.fileSize() <= 8388608,
              let obj = try JSONSerialization.jsonObject(with:Data(contentsOf:file)) as? Message else { throw DriftError("Invalid response.") }
        return obj
    }
}

@MainActor final class Account: NSObject, @preconcurrency SFSafariViewControllerDelegate {
    private var bearer: String?
    private var username = ""
    private var owner = ""
    private var refresh = ""
    private var clientId = ""
    private var validUntil: TimeInterval = 0
    private let home = HomeConnection()
    private static let vaultKey = "discord-session"
    override init() {
        super.init()
        guard let raw = DeviceVault.read(Self.vaultKey),
              let data = try? JSONSerialization.jsonObject(with:Data(raw.utf8)) as? Message,
              data.text("origin") == (origin ?? ""), data.text("owner").matches("[a-f0-9]{64}"),
              data.text("client").matches("[1-9][0-9]{14,20}"), !data.text("access").isEmpty,
              data.real("expires") > Date().timeIntervalSince1970 || !data.text("refresh").isEmpty else { return }
        owner = data.text("owner"); username = data.text("name"); bearer = data.text("access")
        clientId = data.text("client"); refresh = data.text("refresh"); validUntil = data.real("expires")
    }
    private func remember(_ data: Message) throws {
        let access = data.text("access_token")
        guard !access.isEmpty else { throw DriftError("Discord did not return a session.") }
        let next = data["refresh_token"] as? String ?? refresh
        let until = Date().timeIntervalSince1970 + data.real("expires_in")
        let record: Message = ["owner":owner,"name":username,"origin":origin ?? "","client":clientId,
                               "access":access,"refresh":next,"expires":until]
        try DeviceVault.save(Self.vaultKey,String(decoding:try JSONSerialization.data(withJSONObject:record),as:UTF8.self))
        bearer = access; refresh = next; validUntil = until
    }
    private func renew() async throws {
        guard validUntil <= Date().timeIntervalSince1970 + 60 else { return }
        guard !refresh.isEmpty else { throw DriftError("Your session expired. Sign in again.") }
        var form = URLComponents()
        form.queryItems = [URLQueryItem(name:"grant_type",value:"refresh_token"),
                           URLQueryItem(name:"client_id",value:clientId),URLQueryItem(name:"refresh_token",value:refresh)]
        var req = URLRequest(url:URL(string:"https://discord.com/api/oauth2/token")!)
        req.httpMethod = "POST"
        req.setValue("application/x-www-form-urlencoded",forHTTPHeaderField:"Content-Type")
        req.httpBody = Data((form.percentEncodedQuery ?? "").replacingOccurrences(of:"+",with:"%2B").utf8)
        let (data,response) = try await PrivateHTTP.session.data(for:req)
        if let status = (response as? HTTPURLResponse)?.statusCode, [400,401].contains(status) {
            try DeviceVault.remove(Self.vaultKey)
            throw DriftError("Your session expired. Sign in again.")
        }
        _ = try PrivateHTTP.check(response)
        guard let payload = try JSONSerialization.jsonObject(with:data) as? Message else { throw DriftError("Invalid response.") }
        try remember(payload)
        home.reset()
    }
    private var syncing = false
    private var signingIn = false
    private var loginServer: Loopback?
    private var safari: SFSafariViewController?
    private var waiter: CheckedContinuation<String,Error>?
    private let origin: String? = {
        let url = Bundle.main.bundleURL.appendingPathComponent("ui/home-origin.txt")
        guard let value = try? String(contentsOf:url,encoding:.utf8).trimmingCharacters(in:.whitespacesAndNewlines),
              value.matches("https://[a-z0-9][a-z0-9.-]*(:[0-9]{1,5})?"), (URL(string:value)?.port ?? 443) <= 65535 else { return nil }
        return value
    }()
    var session: Message? {
        guard bearer != nil else { return nil }
        var message: Message = ["name":username,"space":String(owner.prefix(32))]
        message["home"] = origin
        return message
    }
    func library() throws -> Library {
        guard bearer != nil else { throw DriftError("Sign in with Discord first.") }
        return try Library(owner:owner)
    }
    func logout() throws {
        guard !syncing else { throw DriftError("Wait for sync to finish.") }
        try DeviceVault.remove(Self.vaultKey)
        home.reset()
        username = ""; owner = ""; bearer = nil; refresh = ""; validUntil = 0
    }
    func forget() throws {
        guard !syncing else { throw DriftError("Wait for sync to finish.") }
        try Pairing.remove(library().owner)
    }
    func cancel() -> Bool {
        guard waiter != nil else { return false }
        complete(.failure(DriftError("Discord sign-in canceled.")))
        return true
    }
    func safariViewControllerDidFinish(_ controller: SFSafariViewController) { _ = cancel() }
    private func complete(_ result: Result<String,Error>) {
        guard let pending = waiter else { return }
        waiter = nil
        loginServer?.stop(); loginServer = nil
        safari?.dismiss(animated:true); safari = nil
        pending.resume(with:result)
    }

    func login(_ client: String,host: UIViewController) async throws -> Message? {
        guard !signingIn, bearer == nil, host.presentedViewController == nil,
              client.matches("[1-9][0-9]{14,20}"),
              let html = try? String(contentsOf:Bundle.main.bundleURL.appendingPathComponent("ui/index.html"),encoding:.utf8),
              html.contains("name=\"discord-application-id\" content=\"\(client)\"") else {
            throw DriftError("Discord is unavailable or another sign-in is active.")
        }
        signingIn = true
        defer { signingIn = false }
        let verifier = try randomToken(48), state = try randomToken(24)
        let challenge = Data(SHA256.hash(data:Data(verifier.utf8))).url64
        let redirect = "http://127.0.0.1:43827/callback"
        let shared = [URLQueryItem(name:"client_id",value:client),URLQueryItem(name:"redirect_uri",value:redirect)]
        var auth = URLComponents(string:"https://discord.com/oauth2/authorize")!
        auth.queryItems = shared + [URLQueryItem(name:"response_type",value:"code"),URLQueryItem(name:"scope",value:"identify"),
            URLQueryItem(name:"state",value:state),URLQueryItem(name:"code_challenge_method",value:"S256"),URLQueryItem(name:"code_challenge",value:challenge)]
        let link = auth.url!
        let server = try Loopback(login:true)
        loginServer = server
        // The Safari sheet keeps the app running during the registered loopback callback.
        let code: String = try await withCheckedThrowingContinuation { pending in
            waiter = pending
            server.callback = { [weak self, weak server] incoming in
                let fields = incoming.queryItems ?? []
                guard fields.filter({ $0.name == "state" }).map({ $0.value }) == [state] else { return false }
                let codes = fields.filter { $0.name == "code" }.compactMap { $0.value }
                let allowed = !fields.contains { $0.name == "error" } && codes.count == 1 && codes[0].matches("[A-Za-z0-9_-]{4,512}")
                Task { @MainActor in
                    guard let self,let server,self.loginServer === server else { return }
                    if allowed { self.complete(.success(codes[0])) }
                    else { self.complete(.failure(DriftError("Discord authorization was declined."))) }
                }
                return true
            }
            server.start { [weak self,weak server,weak host] url in
                Task { @MainActor in
                    guard let self,let server,self.loginServer === server else { return }
                    guard url != nil,let host else {
                        self.complete(.failure(DriftError("Can’t open the sign-in callback. Close other sign-in windows and retry.")))
                        return
                    }
                    let controller = SFSafariViewController(url:link)
                    controller.delegate = self
                    controller.isModalInPresentation = true
                    self.safari = controller
                    host.present(controller,animated:true)
                }
            }
            DispatchQueue.main.asyncAfter(deadline:.now()+120) { [weak self,weak server] in
                if let self,let server,self.loginServer === server { self.complete(.failure(DriftError("Discord sign-in timed out."))) }
            }
        }
        var form = URLComponents()
        form.queryItems = shared + [URLQueryItem(name:"code",value:code),URLQueryItem(name:"grant_type",value:"authorization_code"),
                                     URLQueryItem(name:"code_verifier",value:verifier)]
        var post = URLRequest(url:URL(string:"https://discord.com/api/oauth2/token")!)
        post.httpMethod = "POST"
        post.setValue("application/x-www-form-urlencoded",forHTTPHeaderField:"Content-Type")
        post.httpBody = Data((form.percentEncodedQuery ?? "").utf8)
        let data = try await PrivateHTTP.json(post)
        let token = data.text("access_token")
        guard !token.isEmpty else { throw DriftError("Discord did not return a session.") }
        var profile = URLRequest(url:URL(string:"https://discord.com/api/v10/users/@me")!)
        profile.setValue("Bearer "+token,forHTTPHeaderField:"Authorization")
        let user = try await PrivateHTTP.json(profile)
        guard user.text("id").matches("[0-9]{1,22}"), !user.text("username").isEmpty else { throw DriftError("Discord profile unavailable.") }
        owner = Data(("discord:"+user.text("id")).utf8).hashText
        username = "@"+user.text("username")
        clientId = client
        try remember(data)
        return session
    }
    func sync(_ m: Message, report: @escaping (Bool,Int64,Int64)->Void = {_,_,_ in}) async throws -> Any {
        let local = try library()
        guard !syncing, bearer != nil else { throw DriftError("Another transfer is in progress.") }
        syncing = true
        defer { syncing = false }
        if m.text("op") == "sync" {
            return try await Task.detached(priority:.utility) {
                try LAN.copy(local,host:m.text("host"),pin:m.text("pin"))
            }.value
        }
        guard ["homeLink","homeSync","workspace"].contains(m.text("op")),let origin else { throw DriftError("Drift Home is unavailable.") }
        try await renew()
        guard let bearer else { throw DriftError("Your session expired. Sign in again.") }
        let transfer = m.text("op") == "homeSync"
        do { return try await local.home(origin,bearer:bearer,transfer:transfer,connection:home,
            change:m.text("op")=="workspace" ? m : nil, report:report) }
        catch let error as DriftError where error.message.contains("Account removed") {
            try DeviceVault.remove(Self.vaultKey)
            home.reset(); self.bearer = nil; owner = ""; username = ""; refresh = ""
            throw error
        }
        catch let error as DriftError where error.message.contains("session expired") {
            if home.token == nil { validUntil = 0 }
            home.reset()
            throw DriftError("Reconnecting to Drift Home.")
        }
    }
}
