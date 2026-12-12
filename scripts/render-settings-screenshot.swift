import AppKit

let width = 1280
let height = 800
let image = NSBitmapImageRep(
  bitmapDataPlanes: nil,
  pixelsWide: width,
  pixelsHigh: height,
  bitsPerSample: 8,
  samplesPerPixel: 4,
  hasAlpha: true,
  isPlanar: false,
  colorSpaceName: .deviceRGB,
  bytesPerRow: 0,
  bitsPerPixel: 0
)!
let graphics = NSGraphicsContext(bitmapImageRep: image)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = graphics

func color(_ hex: UInt32) -> NSColor {
  NSColor(
    calibratedRed: CGFloat((hex >> 16) & 0xff) / 255,
    green: CGFloat((hex >> 8) & 0xff) / 255,
    blue: CGFloat(hex & 0xff) / 255,
    alpha: 1
  )
}

func rect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) -> NSRect {
  NSRect(x: x, y: CGFloat(height) - y - h, width: w, height: h)
}

func rounded(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ radius: CGFloat, _ fill: NSColor, _ stroke: NSColor? = nil) {
  let path = NSBezierPath(roundedRect: rect(x, y, w, h), xRadius: radius, yRadius: radius)
  fill.setFill()
  path.fill()
  if let stroke {
    stroke.setStroke()
    path.lineWidth = 1
    path.stroke()
  }
}

func text(_ value: String, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ size: CGFloat, _ tint: NSColor, _ weight: NSFont.Weight = .regular) {
  let attributes: [NSAttributedString.Key: Any] = [
    .font: NSFont.systemFont(ofSize: size, weight: weight),
    .foregroundColor: tint
  ]
  (value as NSString).draw(in: rect(x, y, w, h), withAttributes: attributes)
}

func checkbox(_ x: CGFloat, _ y: CGFloat, checked: Bool) {
  rounded(x, y, 16, 16, 3, checked ? color(0xdce3df) : .white, color(0xcfd8d2))
  if checked {
    text("✓", x + 2, y - 1, 13, 16, 12, color(0xa0aaa4), .bold)
  }
}

color(0xf3f7f4).setFill()
NSBezierPath(rect: rect(0, 0, CGFloat(width), CGFloat(height))).fill()
rounded(165, 25, 950, 750, 18, .white, color(0xdfe8e1))

text("ZooRoam settings", 210, 54, 700, 48, 36, color(0x227344), .bold)
text("Choose the shops to include in price comparisons.", 210, 111, 800, 28, 18, color(0x5e7063))

text("Shipping country", 220, 174, 280, 28, 17, color(0x17241d), .medium)
rounded(220, 207, 300, 44, 8, .white, color(0xdfe8e1))
text("Belgium", 236, 216, 240, 26, 17, color(0x17241d))
text("⌄", 490, 216, 18, 22, 18, color(0x17241d))

rounded(225, 273, 17, 17, 3, color(0x227344))
text("✓", 227, 270, 14, 20, 13, .white, .bold)
text("Only compare shops with verified delivery to my shipping country", 255, 269, 800, 28, 18, color(0x17241d))
text("Shops are automatically selected based on the destination.", 220, 305, 800, 24, 15, color(0x5e7063))

rounded(205, 350, 870, 340, 12, .white, color(0xe4ebe6))
NSColor.white.setFill()
NSBezierPath(rect: rect(222, 341, 210, 19)).fill()
text("Countries and shops", 227, 341, 220, 24, 16, color(0x8b948e), .semibold)

let left = [
  "International (zooplus.com)", "Belgium (zooplus.be)", "Croatia (zooplus.hr)",
  "Denmark (zooplus.dk)", "France (zooplus.fr)", "Greece (zooplus.gr)",
  "Ireland (zooplus.ie)", "Netherlands (zooplus.nl)", "Poland (zooplus.pl)",
  "Romania (zooplus.ro)", "Slovenia (zoohit.si)", "Sweden (zooplus.se)",
  "United Kingdom (zooplus.co.uk)"
]
let right = [
  "Austria (zooplus.at)", "Bulgaria (zooplus.bg)", "Czech Republic (zoohit.cz)",
  "Finland (zooplus.fi)", "Germany (zooplus.de)", "Hungary (zooplus.hu)",
  "Italy (zooplus.it)", "Norway (zooplus.no)", "Portugal (zooplus.pt)",
  "Slovakia (zoohit.sk)", "Spain (zooplus.es)", "Switzerland (zooplus.ch)"
]
let included = Set([
  "International (zooplus.com)", "Belgium (zooplus.be)", "France (zooplus.fr)",
  "Germany (zooplus.de)", "Netherlands (zooplus.nl)"
])
for (column, shops) in [left, right].enumerated() {
  let x: CGFloat = column == 0 ? 230 : 660
  for (row, shop) in shops.enumerated() {
    let y = CGFloat(371 + row * 23)
    checkbox(x, y, checked: included.contains(shop))
    text(shop, x + 26, y - 2, 400, 21, 14, color(0x929b96))
  }
}

text("Delivery estimates exclude weight and postcode surcharges, customs, and conditional discounts.", 210, 703, 870, 22, 13, color(0x5e7063))
rounded(210, 737, 140, 30, 7, color(0x227344))
text("Save settings", 225, 742, 120, 22, 14, .white, .semibold)

NSGraphicsContext.restoreGraphicsState()
let output = URL(fileURLWithPath: "screenshots/03-settings.png")
try image.representation(using: .png, properties: [:])!.write(to: output)
