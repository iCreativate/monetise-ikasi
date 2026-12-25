// ═══════════════════════════════════════════════════════════════════════════
// Monetise iKasi — OCR sweep for baked-in text / third-party brand names
// (dev tool, macOS only, not shipped). Reads images, never writes them.
//
//   swiftc -O tools/asset-audit/ocr-scan.swift -o /tmp/ocr-scan
//   /tmp/ocr-scan file1.png file2.png ... > art-pipeline/ocr-scan.jsonl
//   OCR_SCALE=2 /tmp/ocr-scan ...   (second pass: tiles are upscaled so small lettering on
//                                    dishes, tanks and badges is readable)
//
// Each image is composited on mid-grey, cut into overlapping tiles (upscaled
// when small) and run through Vision text recognition. One JSON object per
// recognised string: {file, text, conf, x, y, w, h} in source pixels.
// ═══════════════════════════════════════════════════════════════════════════
import Foundation
import CoreGraphics
import ImageIO
import Vision

func load(_ path: String) -> CGImage? {
    guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil),
          let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { return nil }
    let w = img.width, h = img.height
    guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
                              space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
    ctx.setFillColor(CGColor(red: 0.5, green: 0.52, blue: 0.55, alpha: 1))
    ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
    ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
    return ctx.makeImage()
}

func esc(_ s: String) -> String {
    return s.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
}

func upscale(_ img: CGImage, _ k: Int) -> CGImage {
    if k <= 1 { return img }
    guard let ctx = CGContext(data: nil, width: img.width * k, height: img.height * k, bitsPerComponent: 8, bytesPerRow: 0,
                              space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return img }
    ctx.interpolationQuality = .high
    ctx.draw(img, in: CGRect(x: 0, y: 0, width: img.width * k, height: img.height * k))
    return ctx.makeImage() ?? img
}
let K = Int(ProcessInfo.processInfo.environment["OCR_SCALE"] ?? "1") ?? 1

for path in CommandLine.arguments.dropFirst() {
    guard let img = load(path) else { FileHandle.standardError.write("skip \(path)\n".data(using: .utf8)!); continue }
    let W = img.width, H = img.height
    let tile = K > 1 ? 512 : 768, step = K > 1 ? 384 : 576
    var seen = Set<String>()
    var y = 0
    while y < H {
        var x = 0
        while x < W {
            let tw = min(tile, W - x), th = min(tile, H - y)
            if tw >= 64 && th >= 64, let crop = img.cropping(to: CGRect(x: x, y: y, width: tw, height: th)) {
                let req = VNRecognizeTextRequest()
                req.recognitionLevel = .accurate
                req.usesLanguageCorrection = false
                req.minimumTextHeight = 0.012
                let handler = VNImageRequestHandler(cgImage: upscale(crop, K), options: [:])
                try? handler.perform([req])
                for obs in (req.results ?? []) {
                    guard let top = obs.topCandidates(1).first, top.confidence > 0.3, top.string.count >= 2 else { continue }
                    let bb = obs.boundingBox
                    let px = x + Int(bb.minX * CGFloat(tw)), py = y + Int((1 - bb.maxY) * CGFloat(th))
                    let key = "\(top.string)|\(px / 40)|\(py / 40)"
                    if seen.contains(key) { continue }
                    seen.insert(key)
                    print("{\"file\":\"\(esc(path))\",\"text\":\"\(esc(top.string))\",\"conf\":\(String(format: "%.2f", top.confidence)),\"x\":\(px),\"y\":\(py),\"w\":\(Int(bb.width * CGFloat(tw))),\"h\":\(Int(bb.height * CGFloat(th)))}")
                }
            }
            x += step
            if x + 64 >= W { break }
        }
        y += step
        if y + 64 >= H { break }
    }
}
