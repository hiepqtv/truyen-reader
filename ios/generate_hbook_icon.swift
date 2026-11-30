import AppKit
import Foundation

// Hbook: original vector-style recreation of the approved book-and-lettermark
// concept; no stock or watermarked artwork is embedded in the IPA.
let output = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "hbook-icon-1024.png"
let width = 1024
let image = NSImage(size: NSSize(width: width, height: width))
image.lockFocus()
defer { image.unlockFocus() }
NSGraphicsContext.current?.imageInterpolation = .high
NSColor(calibratedRed: 0.985, green: 0.985, blue: 0.985, alpha: 1).setFill()
NSRect(x: 0, y: 0, width: width, height: width).fill()
let charcoal = NSColor(calibratedRed: 0.165, green: 0.165, blue: 0.215, alpha: 1)
charcoal.setFill()
NSBezierPath(ovalIn: NSRect(x: 39, y: 39, width: 946, height: 946)).fill()

// Book silhouette: the two halves and the gently curved bottom edge.
func line(_ points: [NSPoint], thickness: CGFloat) {
    let path = NSBezierPath()
    path.lineWidth = thickness
    path.lineCapStyle = .square
    path.lineJoinStyle = .round
    path.move(to: points[0])
    for point in points.dropFirst() { path.line(to: point) }
    NSColor.white.setStroke()
    path.stroke()
}
func bookBorder() {
    let p = NSBezierPath()
    p.move(to: NSPoint(x: 263, y: 675))
    p.curve(to: NSPoint(x: 509, y: 630), controlPoint1: NSPoint(x: 371, y: 687), controlPoint2: NSPoint(x: 459, y: 651))
    p.curve(to: NSPoint(x: 762, y: 675), controlPoint1: NSPoint(x: 565, y: 652), controlPoint2: NSPoint(x: 654, y: 689))
    p.line(to: NSPoint(x: 762, y: 389))
    p.curve(to: NSPoint(x: 509, y: 357), controlPoint1: NSPoint(x: 660, y: 391), controlPoint2: NSPoint(x: 574, y: 381))
    p.curve(to: NSPoint(x: 263, y: 389), controlPoint1: NSPoint(x: 447, y: 381), controlPoint2: NSPoint(x: 355, y: 396))
    p.close()
    p.lineWidth = 22
    p.lineJoinStyle = .miter
    NSColor.white.setStroke()
    p.stroke()
    line([NSPoint(x: 509, y: 630), NSPoint(x: 509, y: 357)], thickness: 19)
}
bookBorder()
for i in 0..<4 {
    let y = CGFloat(609 - i * 49)
    let p = NSBezierPath()
    p.lineWidth = 22
    p.lineCapStyle = .butt
    p.move(to: NSPoint(x: 306, y: y))
    p.curve(to: NSPoint(x: 472, y: y - 21), controlPoint1: NSPoint(x: 373, y: y + 1), controlPoint2: NSPoint(x: 429, y: y - 10))
    NSColor.white.setStroke()
    p.stroke()
}
for i in 0..<3 {
    let y = CGFloat(609 - i * 49)
    let end = i == 2 ? CGFloat(627) : CGFloat(720)
    let p = NSBezierPath()
    p.lineWidth = 22
    p.lineCapStyle = .butt
    p.move(to: NSPoint(x: 551, y: y - 21))
    p.curve(to: NSPoint(x: end, y: y), controlPoint1: NSPoint(x: 597, y: y - 7), controlPoint2: NSPoint(x: end - 43, y: y + 1))
    NSColor.white.setStroke()
    p.stroke()
}
// Heavy legible lettermark in the lower third, without stock-image watermarks.
let text = "H-BOOK" as NSString
let font = NSFont(name: "Georgia-Bold", size: 124) ?? NSFont.systemFont(ofSize: 124, weight: .heavy)
let attributes: [NSAttributedString.Key: Any] = [
    .font: font, .foregroundColor: NSColor.white,
    .kern: -3.0
]
let measured = text.size(withAttributes: attributes)
text.draw(at: NSPoint(x: (CGFloat(width) - measured.width) / 2, y: 194), withAttributes: attributes)
guard let tiff = image.tiffRepresentation,
      let bitmap = NSBitmapImageRep(data: tiff),
      let data = bitmap.representation(using: .png, properties: [:]) else {
    fatalError("Unable to export Hbook PNG")
}
try data.write(to: URL(fileURLWithPath: output))
print("Created Hbook icon: \(output)")
