import Foundation

// iOS does not allow an unsigned download to replace the running application.
// Only open the tag in Safari. Signing and installation stay with the user.
@MainActor final class IOSUpdates {
    private var offer = ""
    func check() async throws -> Message {
        let url = URL(string:"https://api.github.com/repos/HavocProtocol/Drift/releases/latest")!
        var req = URLRequest(url:url)
        req.setValue("Drift-iOS",forHTTPHeaderField:"User-Agent")
        req.timeoutInterval = 15
        let info = try await PrivateHTTP.json(req)
        let tag = info.text("tag_name")
        guard info["draft"] as? Bool == false,info["prerelease"] as? Bool == false,
              tag.matches("v[0-9]{1,4}\\.[0-9]{1,4}\\.[0-9]{1,4}"),
              let installed = Bundle.main.object(forInfoDictionaryKey:"CFBundleShortVersionString") as? String else {
            throw DriftError("Couldn’t verify the latest GitHub release.")
        }
        let version = String(tag.dropFirst())
        offer = ""
        guard version.compare(installed,options:.numeric) == .orderedDescending else { return [:] }
        guard let assets = info["assets"] as? [Message],
              let ipa = assets.first(where: { $0.text("name") == "Drift.ipa" && $0.text("state") == "uploaded" }),
              ipa.number("size") > 0,ipa.text("browser_download_url") == "https://github.com/HavocProtocol/Drift/releases/download/\(tag)/Drift.ipa" else {
            throw DriftError("An iOS package isn’t available for this release yet.")
        }
        offer = version
        return ["version":version,"size":ipa.number("size")]
    }
    func release(_ version: String) -> URL? {
        guard !offer.isEmpty,offer == version else { return nil }
        return URL(string:"https://github.com/HavocProtocol/Drift/releases/tag/v"+offer)
    }
}
