#!/usr/bin/env python3
"""Patch Xcode-generated Safari Web Extension project for the full-screen reader.

Fails closed when converter output changes. Works on GitHub macOS runner.
"""
from pathlib import Path
import json
import re
import sys

root = Path(sys.argv[1]).resolve()
project = next(iter(root.rglob("*.xcodeproj")), None)
if project is None:
    sys.exit("No generated xcodeproj found")
pbx = project / "project.pbxproj"
source = pbx.read_text()
app_sources = list(root.rglob("ViewController.swift"))
extension_sources = list(root.rglob("SafariWebExtensionHandler.swift"))
if len(app_sources) != 1 or len(extension_sources) != 1:
    sys.exit(f"Expected one ViewController and one extension handler; got {app_sources} {extension_sources}")
repo = Path(__file__).resolve().parents[1]
app_sources[0].write_text((repo / "ios/ReaderViewController.swift").read_text())
extension_sources[0].write_text((repo / "ios/SafariWebExtensionHandler.swift").read_text())

# The App Group entitlement must match an actual provisioning profile for BOTH
# the app and extension when signed. Unsigned CI compilation does not need it.
group_id = "group.com.hiepqtv.truyenreader.auto"
entitlements = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>com.apple.security.application-groups</key>
  <array><string>group.com.hiepqtv.truyenreader.auto</string></array>
</dict></plist>
"""
ent_path = root / "TruyenReaderShared.entitlements"
ent_path.write_text(entitlements)
# Add signing entitlement setting to each target build config containing a bundle ID.
pattern = re.compile(r"(?m)^(\s*)(PRODUCT_BUNDLE_IDENTIFIER\s*=\s*[^;]+;)")
count = 0
def configure(match):
    global count
    count += 1
    return (match.group(1) + "CODE_SIGN_ENTITLEMENTS = " + str(ent_path) + ";\n" +
            match.group(1) + match.group(2))
source = pattern.sub(configure, source)
if count < 2:
    sys.exit("No app/extension build settings found for App Group entitlements")
pbx.write_text(source)
# Remove storyboard outlet/action connections from the generated template.
# The replacement ViewController creates its own WKWebView and has no template
# IBOutlets. Old <outlet property="textView" ...> would trigger
# NSUnknownKeyException during storyboard unarchiving on app launch.
import xml.etree.ElementTree as ET
storyboards = list(root.rglob("*.storyboard"))
if not storyboards:
    sys.exit("Missing generated Main.storyboard; cannot verify safe launch")
fixed_controllers = 0
for storyboard in storyboards:
    tree = ET.parse(storyboard)
    changed = False
    for controller in tree.iter("viewController"):
        if controller.attrib.get("customClass") != "ViewController":
            continue
        fixed_controllers += 1
        for connections in list(controller.findall("connections")):
            controller.remove(connections)
            changed = True
    if changed:
        tree.write(storyboard, encoding="utf-8", xml_declaration=True)
if fixed_controllers != 1:
    sys.exit(f"Expected exactly one generated ViewController storyboard scene, found {fixed_controllers}")

# Handle deep links in SceneDelegate. iOS 13+ scene lifecycle does not
# necessarily forward URL opens to AppDelegate. The generated template uses a
# SceneDelegate; fail loudly if its shape changes.
scene_files = list(root.rglob("SceneDelegate.swift"))
if len(scene_files) != 1:
    sys.exit(f"Expected one SceneDelegate.swift for deep link routing, got {len(scene_files)}")
scene_file = scene_files[0]
scene = scene_file.read_text()
if "class SceneDelegate" not in scene or "willConnectTo session:" not in scene:
    sys.exit("Unknown SceneDelegate layout; cannot wire chapter deep link safely")
if "func scene(_ scene: UIScene, openURLContexts" in scene:
    sys.exit("SceneDelegate already implements URL contexts; inspect before editing")
start = re.search(r"func scene\(\s*_ scene: UIScene,\s*willConnectTo session: UISceneSession,\s*options connectionOptions: UIScene\.ConnectionOptions\s*\)\s*\{", scene)
if start is None:
    sys.exit("Could not locate scene willConnect method")
scene = (scene[:start.end()] +
         "\n        ReaderIncomingLink.accept(connectionOptions.urlContexts.first?.url)" +
         scene[start.end():])
end = scene.rfind("}")
if end == -1:
    sys.exit("Missing SceneDelegate closing brace")
scene = scene[:end] + """
    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        ReaderIncomingLink.accept(URLContexts.first?.url)
    }
""" + scene[end:]
scene_file.write_text(scene)
print("Patched SceneDelegate for cold and warm deep links")

print("Removed template storyboard bindings to prevent launch-time KVC crash")
print("Patched generated Swift handlers and App Group entitlements; configurations:", count)
