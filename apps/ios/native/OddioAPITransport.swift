import Foundation

final class OddioAPITransport: NSObject, URLSessionTaskDelegate {
    static let shared = OddioAPITransport()
    static let origin: URL = {
        let production = URL(string: "https://oddio.online")!
        #if DEBUG
        if let raw = Bundle.main.object(forInfoDictionaryKey: "OddioStagingOrigin") as? String,
           let url = URL(string: raw), url.scheme == "https",
           let host = url.host, host.hasSuffix(".vercel.app"),
           url.user == nil, url.password == nil, url.port == nil,
           url.path.isEmpty, url.query == nil, url.fragment == nil {
            return url
        }
        #endif
        return production
    }()
    static func endpoint(_ path: String) -> URL? {
        guard path.hasPrefix("/api/"),
              let url = URL(string: path, relativeTo: origin)?.absoluteURL,
              allowed(url) else { return nil }
        return url
    }
    lazy var session: URLSession = {
        let config = URLSessionConfiguration.default
        config.httpCookieStorage = HTTPCookieStorage.shared
        config.httpShouldSetCookies = true
        config.urlCache = nil
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }()
    static func allowed(_ url: URL?) -> Bool {
        guard let url = url else { return false }
        return url.scheme == "https" && url.host == origin.host &&
            (url.port == nil || url.port == 443) && url.user == nil &&
            url.password == nil && url.path.hasPrefix("/api/")
    }
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        // API calls must not forward credentials or mutation payloads to redirects.
        completionHandler(nil)
    }
}
