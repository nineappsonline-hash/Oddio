import Foundation

final class OddioAPITransport: NSObject, URLSessionTaskDelegate {
    static let shared = OddioAPITransport()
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
        return url.scheme == "https" && url.host == "oddio.online" &&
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
