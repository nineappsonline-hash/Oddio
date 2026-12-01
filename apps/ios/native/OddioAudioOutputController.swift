import UIKit
import AVKit
import AVFoundation

final class OddioAudioOutputController: UIViewController {
    var arabic = false
    private let routeLabel = UILabel()
    private var observer: NSObjectProtocol?
    override func viewDidLoad() {
        super.viewDidLoad()
        overrideUserInterfaceStyle = .dark
        view.backgroundColor = UIColor(red: 16/255, green: 18/255, blue: 20/255, alpha: 1)
        let title = UILabel()
        title.text = arabic ? "مخرج الصوت" : "Audio output"
        title.font = .preferredFont(forTextStyle: .title2)
        title.textAlignment = .center
        routeLabel.font = .preferredFont(forTextStyle: .body)
        routeLabel.textAlignment = .center
        routeLabel.numberOfLines = 2
        let picker = AVRoutePickerView()
        picker.tintColor = .white
        picker.activeTintColor = UIColor(red: 0.45, green: 0.69, blue: 0.70, alpha: 1)
        picker.prioritizesVideoDevices = false
        picker.accessibilityLabel = arabic ? "اختيار جهاز AirPlay" : "Choose AirPlay device"
        picker.widthAnchor.constraint(equalToConstant: 64).isActive = true
        picker.heightAnchor.constraint(equalToConstant: 64).isActive = true
        let hint = UILabel()
        hint.text = arabic ? "اضغط على رمز AirPlay لاختيار جهاز متاح." : "Tap the AirPlay icon to choose an available device."
        hint.font = .preferredFont(forTextStyle: .footnote)
        hint.textColor = .secondaryLabel
        hint.numberOfLines = 0
        hint.textAlignment = .center
        let close = UIButton(type: .system)
        close.setTitle(arabic ? "إغلاق" : "Close", for: .normal)
        close.tintColor = .white
        close.addTarget(self, action: #selector(closeSheet), for: .touchUpInside)
        close.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        let stack = UIStackView(arrangedSubviews: [title, routeLabel, picker, hint, close])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 12
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerYAnchor),
            stack.leadingAnchor.constraint(greaterThanOrEqualTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 20),
            stack.trailingAnchor.constraint(lessThanOrEqualTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -20)
        ])
        refresh()
        observer = NotificationCenter.default.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] _ in self?.refresh() }
    }
    private func refresh() {
        routeLabel.text = AVAudioSession.sharedInstance().currentRoute.outputs.map { $0.portName }.joined(separator: " · ")
    }
    @objc private func closeSheet() { dismiss(animated: true) }
    deinit { if let observer = observer { NotificationCenter.default.removeObserver(observer) } }
}
