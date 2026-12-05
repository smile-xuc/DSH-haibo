import Foundation

struct SemVer: Comparable, Equatable {
    let major: Int
    let minor: Int
    let patch: Int

    init(_ major: Int, _ minor: Int = 0, _ patch: Int = 0) {
        self.major = major
        self.minor = minor
        self.patch = patch
    }

    static func < (lhs: SemVer, rhs: SemVer) -> Bool {
        if lhs.major != rhs.major { return lhs.major < rhs.major }
        if lhs.minor != rhs.minor { return lhs.minor < rhs.minor }
        return lhs.patch < rhs.patch
    }
}

func parseSemver(_ raw: String) -> SemVer? {
    var text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    if text.hasPrefix("v") || text.hasPrefix("V") {
        text.removeFirst()
    }
    if let cut = text.firstIndex(where: { $0 == "-" || $0 == "+" }) {
        text = String(text[..<cut])
    }
    let parts = text.split(separator: ".")
    guard !parts.isEmpty, parts.count <= 3,
          let major = Int(parts[0]) else { return nil }
    let minor = parts.count >= 2 ? Int(parts[1]) : 0
    let patch = parts.count == 3 ? Int(parts[2]) : 0
    guard let minor, let patch else { return nil }
    return SemVer(major, minor, patch)
}

private func satisfiesComparator(_ version: SemVer, comparator: String) -> Bool {
    if comparator.hasPrefix(">="), let base = parseSemver(String(comparator.dropFirst(2))) {
        return version >= base
    }
    if comparator.hasPrefix("<="), let base = parseSemver(String(comparator.dropFirst(2))) {
        return version <= base
    }
    if comparator.hasPrefix(">"), let base = parseSemver(String(comparator.dropFirst(1))) {
        return version > base
    }
    if comparator.hasPrefix("<"), let base = parseSemver(String(comparator.dropFirst(1))) {
        return version < base
    }
    if comparator.hasPrefix("^"), let base = parseSemver(String(comparator.dropFirst(1))) {
        guard version >= base else { return false }
        if base.major > 0 { return version.major == base.major }
        if base.minor > 0 { return version.major == 0 && version.minor == base.minor }
        return version == base
    }
    if comparator.hasPrefix("~"), let base = parseSemver(String(comparator.dropFirst(1))) {
        return version >= base && version.major == base.major && version.minor == base.minor
    }
    let stripped = comparator.hasPrefix("=") ? String(comparator.dropFirst(1)) : comparator
    if let base = parseSemver(stripped) {
        return version == base
    }
    return false
}

func satisfiesNodeRange(_ version: SemVer, range: String) -> Bool {
    let clauses = range.components(separatedBy: "||")
    for clause in clauses {
        let tokens = clause.split(whereSeparator: \.isWhitespace).map(String.init)
        guard !tokens.isEmpty else { continue }
        if tokens.allSatisfy({ satisfiesComparator(version, comparator: $0) }) {
            return true
        }
    }
    return false
}

private func readRequiredNodeEngine(dshPackageJSON: URL) -> String? {
    guard let data = try? Data(contentsOf: dshPackageJSON),
          let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let engines = obj["engines"] as? [String: Any],
          let nodeRange = engines["node"] as? String else { return nil }
    let trimmed = nodeRange.trimmingCharacters(in: .whitespacesAndNewlines)
    return trimmed.isEmpty ? nil : trimmed
}

func probeNodeVersion(executableURL: URL) -> SemVer? {
    let process = Process()
    let pipe = Pipe()
    process.executableURL = executableURL
    process.arguments = ["-v"]
    process.standardOutput = pipe
    process.standardError = FileHandle.nullDevice
    process.standardInput = FileHandle.nullDevice
    do {
        try process.run()
        process.waitUntilExit()
        guard process.terminationStatus == 0 else { return nil }
        let output = String(decoding: pipe.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
        return parseSemver(output)
    } catch {
        return nil
    }
}

let defaultFallbackNodeURLs: [URL] = [
    "/opt/homebrew/bin/node",
    "/opt/homebrew/opt/node@24/bin/node",
    "/usr/local/bin/node",
    "/usr/local/opt/node@24/bin/node",
].map { URL(fileURLWithPath: $0) }

struct RuntimeLaunchSpec {
    let executableURL: URL
    let arguments: [String]
    let environment: [String: String]
    let pathEntries: [String]
}

func resolveRuntimeLaunch(resourcesURL: URL, bundleURL: URL, applicationSupportURL: URL,
                          electronExecutableName: String?,
                          fallbackNodeURLs: [URL] = defaultFallbackNodeURLs,
                          versionProbe: (URL) -> SemVer? = probeNodeVersion) -> RuntimeLaunchSpec? {
    let fileManager = FileManager.default
    let runtime = applicationSupportURL.appendingPathComponent("runtime", isDirectory: true)
    let standaloneNode = resourcesURL.appendingPathComponent("resources/node/bin/node")
    let standaloneDshDir = runtime.appendingPathComponent("node_modules/@deepseek-ai/dsh", isDirectory: true)
    let standaloneEntry = standaloneDshDir.appendingPathComponent("lib/bin.js")
    if fileManager.fileExists(atPath: standaloneEntry.path) {
        let requiredEngine = readRequiredNodeEngine(dshPackageJSON: standaloneDshDir.appendingPathComponent("package.json"))
        var selectedNode: URL? = nil
        if fileManager.isExecutableFile(atPath: standaloneNode.path) {
            if let requiredEngine {
                if let version = versionProbe(standaloneNode), satisfiesNodeRange(version, range: requiredEngine) {
                    selectedNode = standaloneNode
                }
            } else {
                selectedNode = standaloneNode
            }
        }
        if selectedNode == nil, let requiredEngine {
            for candidate in fallbackNodeURLs where fileManager.isExecutableFile(atPath: candidate.path) {
                if let version = versionProbe(candidate), satisfiesNodeRange(version, range: requiredEngine) {
                    selectedNode = candidate
                    break
                }
            }
        }
        if selectedNode == nil, fileManager.isExecutableFile(atPath: standaloneNode.path) {
            selectedNode = standaloneNode
        }
        if let selectedNode {
            return RuntimeLaunchSpec(
                executableURL: selectedNode,
                arguments: [standaloneEntry.path, "web", "--no-open", "--host", "127.0.0.1", "--port", "0"],
                environment: [:],
                pathEntries: [
                    selectedNode.deletingLastPathComponent().path,
                    runtime.appendingPathComponent("node_modules/.bin").path,
                ]
            )
        }
    }

    guard let electronExecutableName,
          !electronExecutableName.isEmpty,
          URL(fileURLWithPath: electronExecutableName).lastPathComponent == electronExecutableName else { return nil }
    let electronExecutable = bundleURL.appendingPathComponent("Contents/MacOS/\(electronExecutableName)")
    let bundledEntry = resourcesURL.appendingPathComponent("app/node_modules/@deepseek-ai/dsh/lib/bin.js")
    guard fileManager.isExecutableFile(atPath: electronExecutable.path),
          fileManager.fileExists(atPath: bundledEntry.path) else { return nil }

    return RuntimeLaunchSpec(
        executableURL: electronExecutable,
        arguments: ["--expose-internals", bundledEntry.path, "web", "--no-open", "--host", "127.0.0.1", "--port", "0"],
        environment: ["ELECTRON_RUN_AS_NODE": "1"],
        pathEntries: [resourcesURL.appendingPathComponent("app/node_modules/.bin").path]
    )
}
