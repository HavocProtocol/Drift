"""Generate iOS metadata from the same version and icon as Android."""
import pathlib, plistlib, re, struct, sys, xml.etree.ElementTree as ET, zlib
app = pathlib.Path(sys.argv[1])
ns = '{http://schemas.android.com/apk/res/android}'
manifest = ET.parse('android/AndroidManifest.xml').getroot()
version = manifest.get(ns+'versionName')
code = manifest.get(ns+'versionCode')
assert re.fullmatch(r'\d+\.\d+\.\d+', version) and code.isdigit()
icons = ['Drift60']
info = dict(CFBundleDevelopmentRegion='en', CFBundleDisplayName='Drift',
    CFBundleExecutable='Drift', CFBundleIdentifier='studio.drift.remix.ios',
    CFBundleInfoDictionaryVersion='6.0', CFBundleName='Drift', CFBundlePackageType='APPL',
    CFBundleShortVersionString=version, CFBundleVersion=code,
    CFBundleIcons={'CFBundlePrimaryIcon':{'CFBundleIconFiles':icons}},
    CFBundleIconFiles=icons, LSRequiresIPhoneOS=True, UIDeviceFamily=[1],
    MinimumOSVersion='17.0', CFBundleSupportedPlatforms=[sys.argv[2]],
    UILaunchScreen={}, UIUserInterfaceStyle='Dark', UIBackgroundModes=['audio','fetch'],
    BGTaskSchedulerPermittedIdentifiers=['studio.drift.remix.ios.refresh'],
    UISupportedInterfaceOrientations=['UIInterfaceOrientationPortrait'],
    NSLocalNetworkUsageDescription='Connect to the Windows PC you pair with Drift to sync your saved mixes.',
    NSCameraUsageDescription='Scan the pairing code displayed by Drift on your PC.',
    NSAppTransportSecurity={'NSAllowsLocalNetworking':True})
(app/'Info.plist').write_bytes(plistlib.dumps(info))
# Render the existing four rounded strokes with an opaque background for iOS.
paths = ET.parse('android/res/drawable/drift.xml').getroot()
bg = bytes.fromhex(paths[0].get(ns+'fillColor')[1:])
strokes = [(list(map(float,re.findall(r'[\d.]+',p.get(ns+'pathData')))),
            float(p.get(ns+'strokeWidth'))/2, bytes.fromhex(p.get(ns+'strokeColor')[1:]))
           for p in list(paths)[1:]]
def pixel(x,y):
    for (a,b,c,d),radius,color in strokes:
        dx,dy=c-a,d-b
        t=max(0,min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy)))
        if (x-a-dx*t)**2+(y-b-dy*t)**2<=radius**2:
            return color
    return bg
def chunk(kind,data):
    return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data))
for scale in (2,3):
    size=60*scale
    data=bytearray()
    for y in range(size):
        data.append(0)
        for x in range(size):
            values=[pixel((x+i)*64/size,(y+j)*64/size) for i in (.25,.75) for j in (.25,.75)]
            data.extend(sum(channel)//4 for channel in zip(*values))
    png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',size,size,8,2,0,0,0))
    (app/f'Drift60@{scale}x.png').write_bytes(png+chunk(b'IDAT',zlib.compress(data))+chunk(b'IEND',b''))
print('Bundling Drift', version, code, sys.argv[2])
