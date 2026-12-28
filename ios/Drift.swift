import UIKit
import BackgroundTasks
import WebKit
import MediaPlayer
import AVFoundation
import UniformTypeIdentifiers

typealias Message = [String:Any]
extension Dictionary where Key == String, Value == Any {
    func text(_ key: String) -> String { self[key] as? String ?? "" }
    func number(_ key: String) -> Int { (self[key] as? NSNumber)?.intValue ?? 0 }
    func real(_ key: String) -> Double { (self[key] as? NSNumber)?.doubleValue ?? 0 }
}
let files = FileManager.default
let support = files.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0]
let temporary = files.temporaryDirectory.appendingPathComponent("DriftImports")

@main final class Drift: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let win = UIWindow(frame:UIScreen.main.bounds)
        let studio = Studio()
        win.rootViewController = studio
        BGTaskScheduler.shared.register(forTaskWithIdentifier:Studio.refreshID,using:.main){ [weak studio] task in
            guard let studio else { task.setTaskCompleted(success:false); return }
            Task { @MainActor in studio.refreshLibrary(task) }
        }
        window = win
        win.makeKeyAndVisible()
        return true
    }
}

final class Studio: UIViewController, WKNavigationDelegate, WKScriptMessageHandler,
                    UIDocumentPickerDelegate, WKUIDelegate {
    static let refreshID = "studio.drift.remix.ios.refresh"
    func scheduleLibrary(){
        guard account.session != nil, !testMode else {return}
        let request = BGAppRefreshTaskRequest(identifier:Self.refreshID)
        request.earliestBeginDate = Date(timeIntervalSinceNow:15*60)
        try? BGTaskScheduler.shared.submit(request)
    }
    func refreshLibrary(_ job: BGTask){
        scheduleLibrary()
        let work = Task { @MainActor in
            do {
                _ = try await self.account.sync(["op":"homeSync"])
                self.web?.evaluateJavaScript("window.driftResume?.()",completionHandler:nil)
                job.setTaskCompleted(success:!Task.isCancelled)
            } catch {job.setTaskCompleted(success:false)}
        }
        job.expirationHandler = { work.cancel() }
    }
    private var server: Loopback!
    private var web: WKWebView!
    private var page: URL?
    private var tracks = [URL]()
    private var decoded: URL?
    private var picker: CheckedContinuation<[URL],Error>?
    private var mix: Mix?
    private var batchFiles: [URL]?
    private func discardBatch(){
        for file in batchFiles ?? [] { try? files.removeItem(at:file) }
        batchFiles = nil
    }
    private var prefs = UserDefaults.standard.dictionary(forKey:"preferences") as? [String:String] ?? [:]
    private let account = Account()
    private let updates = IOSUpdates()
    private let audio = AVAudioSession.sharedInstance()
    private var hasPlayed = false
    private var testMode = false

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red:0.063,green:0.059,blue:0.086,alpha:1)
        do {
            try files.createDirectory(at:support,withIntermediateDirectories:true)
            if files.fileExists(atPath:temporary.path) { try files.removeItem(at:temporary) }
            try files.createDirectory(at:temporary,withIntermediateDirectories:true)
            server = try Loopback()
        } catch { failure(); return }
        try? audio.setCategory(.playback,mode:.default)
        installCommands()
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self,name:"drift")
        // Restore only Drift preferences across changes to the ephemeral HTTP port.
        if let bytes = try? JSONSerialization.data(withJSONObject:prefs),let json = String(data:bytes,encoding:.utf8) {
            let restore = "for(const [k,v] of Object.entries(\(json)))localStorage.setItem('drift.'+k,v)"
            config.userContentController.addUserScript(WKUserScript(source:restore,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        }
        #if targetEnvironment(simulator)
        testMode = ProcessInfo.processInfo.arguments.contains("--drift-test")
        if testMode { configureTest(config) }
        #endif
        web = WKWebView(frame:.zero,configuration:config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = view.backgroundColor
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.keyboardDismissMode = .onDrag
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([web.leadingAnchor.constraint(equalTo:safe.leadingAnchor),
            web.trailingAnchor.constraint(equalTo:safe.trailingAnchor),web.topAnchor.constraint(equalTo:safe.topAnchor),
            web.bottomAnchor.constraint(equalTo:safe.bottomAnchor)])
        server.start { [weak self] url in
            DispatchQueue.main.async {
                guard let self else { return }
                guard let url else { self.failure(); return }
                self.page = url
                self.web.load(URLRequest(url:url))
            }
        }
    }
    private func failure() {
        let label = UILabel(frame:view.bounds)
        label.text = "Drift couldn’t open. Please restart the app."
        label.textColor = .white
        label.textAlignment = .center
        label.autoresizingMask = [.flexibleWidth,.flexibleHeight]
        view.addSubview(label)
    }
    func webView(_ webView: WKWebView,decidePolicyFor action: WKNavigationAction,decisionHandler: @escaping (WKNavigationActionPolicy)->Void) {
        decisionHandler(action.targetFrame?.isMainFrame == true && action.request.url == page ? .allow : .cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if let running = mix { Task { await running.discard() } }
        mix = nil
        UIApplication.shared.isIdleTimerDisabled = false
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        webView.reload()
    }
    func userContentController(_ userContentController: WKUserContentController,didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, page != nil, web.url == page, let m = message.body as? Message else { return }
        let id = m.number("id")
        Task {
            var response: Message = ["id":id]
            do { response["value"] = try await handle(m) ?? NSNull() }
            catch { response["error"] = (error as? DriftError)?.message ?? "Drift couldn’t complete this action. Check the file, available space and connection." }
            if id != 0 {
                web.callAsyncJavaScript("window.deliver(answer)",arguments:["answer":response],in:nil,in:.page,completionHandler:nil)
            }
        }
    }

    private func item(_ file: URL) -> Message {
        let key = tracks.count
        tracks.append(file)
        return ["key":key,"name":file.deletingPathExtension().lastPathComponent,"format":file.pathExtension.uppercased()]
    }
    private func selected(_ m: Message) throws -> URL {
        let key = m.number("key")
        guard tracks.indices.contains(key) else { throw DriftError("Choose a track again.") }
        return tracks[key]
    }
    private func restore() throws -> Message? {
        guard let bookmark = UserDefaults.standard.data(forKey:"lastTrack") else { return nil }
        var stale = false
        let url = try URL(resolvingBookmarkData:bookmark,options:.withoutUI,relativeTo:nil,bookmarkDataIsStale:&stale)
        if stale { try remember(url) }
        return item(url)
    }
    private func remember(_ url: URL) throws {
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        let bookmark = try url.bookmarkData(options:.minimalBookmark,includingResourceValuesForKeys:nil,relativeTo:nil)
        UserDefaults.standard.set(bookmark,forKey:"lastTrack")
    }
    private func handle(_ m: Message) async throws -> Any? {
        let op = m.text("op")
        switch op {
        case "preference":
            let k = m.text("key"), v = m.text("value")
            if k.count <= 50, v.utf8.count < 512000 {
                prefs[k] = v
                UserDefaults.standard.set(prefs,forKey:"preferences")
            }
        case "open":
            return try await pick([.audio,.movie],multiple:true).map { item($0) }
        case "thumbnail":
            guard let bytes = Data(base64Encoded:m.text("data")),bytes.count <= 2097152,
                  bytes.starts(with:[0xff,0xd8]) else { throw DriftError("Invalid JPEG.") }
            let file = temporary.appendingPathComponent(UUID().uuidString).appendingPathExtension("jpg")
            try bytes.write(to:file)
            defer { try? files.removeItem(at:file) }
            return try await save(file,title:"Thumbnail")
        case "readLyrics","readFont":
            guard let file = try await pick([.data],multiple:false).first else { return nil }
            let access = file.startAccessingSecurityScopedResource()
            defer { if access { file.stopAccessingSecurityScopedResource() } }
            let input = try FileHandle(forReadingFrom:file)
            defer { try? input.close() }
            let bound = op == "readFont" ? 2097152 : 256000
            guard let bytes = try input.read(upToCount:bound+1),bytes.count <= bound else { throw DriftError("Selected file is too large.") }
            if op == "readFont" { return bytes.base64EncodedString() }
            guard let text = String(data:bytes,encoding:.utf8) else { throw DriftError("Choose a UTF-8 subtitle file.") }
            return text
        case "readPreset":
            guard let file = try await pick([.json],multiple:false).first else { return nil }
            let access = file.startAccessingSecurityScopedResource()
            defer { if access { file.stopAccessingSecurityScopedResource() } }
            let input = try FileHandle(forReadingFrom:file)
            defer { try? input.close() }
            guard let bytes = try input.read(upToCount:16385),bytes.count <= 16384,
                  let text = String(data:bytes,encoding:.utf8) else { throw DriftError("Choose a preset of at most 16 KB.") }
            return text
        case "writePreset":
            let bytes = Data(m.text("data").utf8)
            guard bytes.count <= 16384 else { throw DriftError("Invalid preset size.") }
            let file = temporary.appendingPathComponent(UUID().uuidString).appendingPathExtension("json")
            try bytes.write(to:file)
            defer { try? files.removeItem(at:file) }
            return try await save(file,title:"Preset")
        case "picture":
            let types: [UTType] = m.text("format") == "mp4" ? [.mpeg4Movie] : [.jpeg,.png,.gif,.heic,.webP]
            guard let file = try await pick(types,multiple:false).first else { return nil }
            let access = file.startAccessingSecurityScopedResource()
            defer { if access { file.stopAccessingSecurityScopedResource() } }
            let dest = temporary.appendingPathComponent(UUID().uuidString).appendingPathExtension(file.pathExtension)
            try files.copyItem(at:file,to:dest)
            return ["url":server.expose(dest)]
        case "saveQueue":
            let order = try JSONDecoder().decode([Int].self,from:Data(m.text("data").utf8))
            guard order.count <= 50 else { return false }
            let saved: [Data] = order.map { i in
                guard tracks.indices.contains(i) else { return Data() }
                let url = tracks[i], access = url.startAccessingSecurityScopedResource()
                defer { if access { url.stopAccessingSecurityScopedResource() } }
                return (try? url.bookmarkData(options:.minimalBookmark,includingResourceValuesForKeys:nil,relativeTo:nil)) ?? Data()
            }
            UserDefaults.standard.set(saved,forKey:"queueBookmarks")
            return true
        case "readQueue":
            let saved = UserDefaults.standard.array(forKey:"queueBookmarks") as? [Data] ?? []
            return saved.map { bookmark -> Any in
                var stale = false
                guard !bookmark.isEmpty, let url = try? URL(resolvingBookmarkData:bookmark,options:.withoutUI,relativeTo:nil,bookmarkDataIsStale:&stale) else { return NSNull() }
                return self.item(url)
            }
        case "tagBytes":
            let file = try selected(m), access = file.startAccessingSecurityScopedResource()
            defer { if access { file.stopAccessingSecurityScopedResource() } }
            let reader = try FileHandle(forReadingFrom:file)
            defer { try? reader.close() }
            return try reader.read(upToCount:1572864)?.base64EncodedString()
        case "lastTrack": return try restore()
        case "rememberTrack":
            UserDefaults.standard.removeObject(forKey:"lastTrack")
            if m.number("key") >= 0 { try remember(selected(m)) }
            return true
        case "decode":
            let input = try selected(m)
            let access = input.startAccessingSecurityScopedResource()
            defer { if access { input.stopAccessingSecurityScopedResource() } }
            let wav = temporary.appendingPathComponent(UUID().uuidString+".wav")
            do { try await Audio.decode(input,to:wav) }
            catch { try? files.removeItem(at:wav); throw error }
            if let old = decoded { try? files.removeItem(at:old) }
            decoded = wav
            return server.expose(wav)
        case "mediaState": nowPlaying(m)
        case "mediaStateClear": MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        case "session": scheduleLibrary(); return account.session
        case "auth": throw DriftError("Email and password sign-in is temporarily unavailable.")
        case "discord": return try await account.login(m.text("client"),host:self)
        case "cancelDiscord": return account.cancel()
        case "logout": try account.logout(); BGTaskScheduler.shared.cancel(taskRequestWithIdentifier:Self.refreshID); server.revoke()
        case "list": return try account.library().list()
        case "view": return server.expose(try account.library().file(m.text("file")))
        case "copy": return try await save(account.library().file(m.text("file")),title:m.text("name"))
        case "forget": try account.forget()
        case "sync","homeLink","homeSync","workspace":
            if op == "homeSync" {scheduleLibrary()}
            return try await account.sync(m){ [weak self] upload,done,length in
                DispatchQueue.main.async {
                    self?.web?.evaluateJavaScript("window.driftProgress?.(\(upload),\(done),\(length))",completionHandler:nil)
                }
            }
        case "batchBegin":
            guard batchFiles == nil, mix == nil else { throw DriftError("Export already active.") }
            batchFiles = []
            return true
        case "batchEnd":
            guard let batch = batchFiles,!batch.isEmpty,mix == nil else { throw DriftError("No completed batch.") }
            defer { discardBatch() }
            let saved = try await choose(UIDocumentPickerViewController(forExporting:batch,asCopy:true))
            return !saved.isEmpty
        case "freeSpace":
            let attrs = try FileManager.default.attributesOfFileSystem(forPath:NSTemporaryDirectory())
            return attrs[.systemFreeSize] as? NSNumber
        case "target":
            guard mix == nil else { throw DriftError("An export is already in progress.") }
            if m["inside"] as? Bool == true { _ = try account.library() }
            mix = try Mix(m)
            UIApplication.shared.isIdleTimerDisabled = true
            return true
        case "frame","pcm":
            guard let mix else { throw DriftError("Export canceled.") }
            try await mix.chunk(m)
        case "abort":
            discardBatch()
            let previous = mix
            mix = nil
            UIApplication.shared.isIdleTimerDisabled = false
            await previous?.discard()
        case "finish":
            guard let current = mix else { throw DriftError("Export canceled.") }
            defer {
                if current === mix { mix = nil }
                UIApplication.shared.isIdleTimerDisabled = false
                Task { await current.discard() }
            }
            let file = try await current.finish()
            guard current === mix else { throw DriftError("Export canceled.") }
            if let batch = batchFiles {
                guard batch.count < 50 else { throw DriftError("Choose up to 50 tracks.") }
                let dest = temporary.appendingPathComponent(String(format:"%02d - ",batch.count+1)+file.lastPathComponent)
                try files.moveItem(at:file,to:dest)
                batchFiles?.append(dest)
                return true
            }
            #if targetEnvironment(simulator)
            if testMode { return try await testFile(file) }
            #endif
            if current.inside {
                try account.library().save(file,title:current.name,details:m)
                return true
            }
            return try await save(file)
        case "checkUpdate":
            if testMode { return ["disabled":true] }
            return try await updates.check()
        case "installUpdate":
            guard let link = updates.release(m.text("name")),await UIApplication.shared.open(link) else {
                throw DriftError("Check for updates again or open GitHub Releases in Safari.")
            }
            return true
        #if targetEnvironment(simulator)
        case "testImport":
            guard testMode else { return nil }
            return item(Bundle.main.bundleURL.appendingPathComponent("ui/demo.mp3"))
        case "testStep","testDone":
            if testMode { recordStep(m.text("value"),final:op == "testDone") }
        #endif
        default: throw DriftError("Unsupported operation.")
        }
        return nil
    }

    private func choose(_ controller: UIDocumentPickerViewController) async throws -> [URL] {
        guard picker == nil && presentedViewController == nil else { throw DriftError("Close the current sheet and try again.") }
        return try await withCheckedThrowingContinuation { continuation in
            picker = continuation
            controller.delegate = self
            controller.modalPresentationStyle = .fullScreen
            present(controller,animated:true)
        }
    }
    private func pick(_ types: [UTType],multiple: Bool) async throws -> [URL] {
        let picker = UIDocumentPickerViewController(forOpeningContentTypes:types,asCopy:false)
        picker.allowsMultipleSelection = multiple
        return try await choose(picker)
    }
    private func save(_ url: URL,title: String? = nil) async throws -> Bool {
        var source = url
        if let title {
            let name = String(title.prefix(45)).replacingOccurrences(of:"/",with:"-").replacingOccurrences(of:":",with:"-")
            let folder = temporary.appendingPathComponent(UUID().uuidString)
            try files.createDirectory(at:folder,withIntermediateDirectories:true)
            source = folder.appendingPathComponent(name+" - Drift."+url.pathExtension)
            try files.copyItem(at:url,to:source)
        }
        defer { if source != url { try? files.removeItem(at:source.deletingLastPathComponent()) } }
        let saved = try await choose(UIDocumentPickerViewController(forExporting:[source],asCopy:true))
        return !saved.isEmpty
    }
    func documentPicker(_ controller: UIDocumentPickerViewController,didPickDocumentsAt urls: [URL]) {
        let pending = picker; picker = nil; pending?.resume(returning:urls)
    }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        let pending = picker; picker = nil; pending?.resume(returning:[])
    }
    func webView(_ webView: WKWebView,requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo,type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        guard type == .camera, frame.isMainFrame, let page, webView.url == page,
              origin.host == page.host, origin.port == page.port, origin.protocol == page.scheme else {
            decisionHandler(.deny); return
        }
        decisionHandler(.prompt)
    }

    private func installCommands() {
        let center = MPRemoteCommandCenter.shared()
        for (command,op) in [(center.playCommand,"play"),(center.pauseCommand,"pause"),
                             (center.nextTrackCommand,"next"),(center.previousTrackCommand,"previous")] {
            command.addTarget { [weak self] _ in
                Task { @MainActor in self?.transport(op) }
                return .success
            }
        }
        center.changePlaybackPositionCommand.addTarget { [weak self] event in
            guard let event = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            Task { @MainActor in self?.transport("seek",event.positionTime*1000) }
            return .success
        }
        NotificationCenter.default.addObserver(self,selector:#selector(interruption(_:)),name:AVAudioSession.interruptionNotification,object:nil)
        NotificationCenter.default.addObserver(self,selector:#selector(route(_:)),name:AVAudioSession.routeChangeNotification,object:nil)
    }
    @objc private func interruption(_ note: Notification) {
        if note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue { transport("pause") }
    }
    @objc private func route(_ note: Notification) {
        if note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue { transport("pause") }
    }
    private func transport(_ op: String,_ position: Double = 0) {
        web.callAsyncJavaScript("window.driftTransport?.(op,pos)",arguments:["op":op,"pos":position],in:nil,in:.page,completionHandler:nil)
    }
    private func nowPlaying(_ m: Message) {
        let playing = m["playing"] as? Bool == true
        if playing { try? audio.setActive(true); hasPlayed = true }
        if !hasPlayed { return }
        let center = MPRemoteCommandCenter.shared()
        center.nextTrackCommand.isEnabled = m["next"] as? Bool == true
        center.previousTrackCommand.isEnabled = m["previous"] as? Bool == true
        MPNowPlayingInfoCenter.default().nowPlayingInfo = [
            MPMediaItemPropertyTitle:m.text("title"),MPMediaItemPropertyArtist:"Drift",
            MPMediaItemPropertyPlaybackDuration:m.real("duration")/1000,
            MPNowPlayingInfoPropertyElapsedPlaybackTime:m.real("position")/1000,
            MPNowPlayingInfoPropertyPlaybackRate:playing ? 1.0 : 0.0]
    }
}
