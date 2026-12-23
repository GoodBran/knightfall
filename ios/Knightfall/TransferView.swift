import SwiftUI
import UniformTypeIdentifiers

private struct ProgressDocument: FileDocument {
    static var readableContentTypes: [UTType] { [.json] }
    let data: Data

    init(_ data: Data) { self.data = data }

    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents else { throw CocoaError(.fileReadCorruptFile) }
        self.data = data
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: data)
    }
}

struct TransferView: View {
    let game: Game
    @State private var importing = false
    @State private var exporting = false
    @State private var document: ProgressDocument?
    @State private var pending: (Data, ProgressPreview)?
    @State private var error: String?

    var body: some View {
        Form {
            Group {
                if let (data, preview) = pending {
                    Section("From the file") {
                        LabeledContent("Puzzle", value: preview.number.formatted())
                        LabeledContent("Solved", value: preview.solved.formatted())
                        LabeledContent("Best streak", value: preview.best.formatted())
                    }
                    Section {
                        Text("This replaces the progress on this iPhone. Your settings stay the same.")
                        Button("Replace progress", role: .destructive) {
                            do { try game.restore(data) }
                            catch { self.error = "Couldn’t save progress. Check the available storage on this iPhone." }
                        }
                        Button("Cancel") { pending = nil; error = nil }
                    }
                } else {
                    Section {
                        Button {
                            do {
                                document = try ProgressDocument(game.core.export())
                                exporting = true
                                error = nil
                            } catch { self.error = "Couldn’t prepare the file." }
                        } label: { Label("Save progress file", systemImage: "square.and.arrow.up") }
                        Button { importing = true } label: {
                            Label("Load progress file", systemImage: "square.and.arrow.down")
                        }
                    } footer: {
                        Text("Save your puzzle, history and statistics to Files. You can load this file on another iPhone or in the web game under More → Settings → Transfer progress.")
                    }
                }
                if let error { Text(error).foregroundStyle(.red) }
            }
            .listRowBackground(Theme.card)
        }
        .onField()
        .navigationTitle("Transfer progress")
        .navigationBarTitleDisplayMode(.inline)
        .fileExporter(isPresented: $exporting, document: document, contentType: .json,
                      defaultFilename: "Rook-\(Date.now.ISO8601Format().prefix(10))") { result in
            if case .failure = result { error = "Couldn’t save the file. Try another location." }
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: [.json]) { result in
            do {
                let url = try result.get()
                let scoped = url.startAccessingSecurityScopedResource()
                defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                let file = try FileHandle(forReadingFrom: url)
                defer { try? file.close() }
                let limit = game.core.catalog.maxFileBytes
                guard let data = try file.read(upToCount: limit + 1), data.count <= limit,
                      let text = String(data: data, encoding: .utf8) else { throw GameError.invalidPosition }
                let preview: ProgressPreview = try game.core.read("preview", [text])
                pending = (data, preview)
                error = nil
            } catch { self.error = "Choose a valid Rook or Knightfall progress file. Your progress is unchanged." }
        }
    }
}
