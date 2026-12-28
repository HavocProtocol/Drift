#if targetEnvironment(simulator)
import Foundation
import AVFoundation
import WebKit

// Simulator-only checks use the bundled demo. No accounts, picked files, exports
// to the user's Files app, or live network services are involved.
extension Studio {
    func recordStep(_ value: String,final: Bool = false) {
        let dir = files.urls(for:.documentDirectory,in:.userDomainMask)[0]
        try? Data((String(value.prefix(400))+"\n").utf8).write(to:dir.appendingPathComponent(final ? "smoke.txt":"step.txt"),options:.atomic)
    }
    func testFile(_ url: URL) async throws -> Bool {
        let asset = AVURLAsset(url:url)
        let tracks = try await asset.loadTracks(withMediaType:.audio)
        guard !tracks.isEmpty,try await asset.load(.duration).seconds > 0.1 else { throw DriftError("Exported audio failed validation.") }
        if url.pathExtension == "mp4" {
            guard let video = try await asset.loadTracks(withMediaType:.video).first,
                  try await video.load(.naturalSize).height == 720 else { throw DriftError("No 720p video.") }
        }
        if url.pathExtension == "mp3" {
            let testLibrary = try Library(owner:Data(UUID().uuidString.utf8).hashText)
            defer { try? files.removeItem(at:testLibrary.folder) }
            let hash = try url.sha256()
            try testLibrary.save(url,title:"Simulator mix",details:["visual":1,"seconds":0.5])
            guard let result = try testLibrary.list().first, result.text("name") == "Simulator mix",
                  try testLibrary.file(result.text("file")).sha256() == hash else {
                throw DriftError("The test library mix did not round-trip.")
            }
        }
        recordStep("Checked "+url.pathExtension)
        return true
    }
    func configureTest(_ config: WKWebViewConfiguration) {
        let source = #"""
        (() => {
          const report=(value,op='testStep')=>window.webkit.messageHandlers.drift.postMessage({op,value:String(value),id:0});
          const failTest=e=>report('FAIL '+(e?.message||e),'testDone');
          window.addEventListener('error',e=>failTest(e.message+' '+e.lineno));
          window.addEventListener('unhandledrejection',e=>failTest(e.reason));
          const sleep=ms=>new Promise(r=>setTimeout(r,ms));
          async function until(ready){
            for(let i=0;i<600;i++){
              if(ready())return;
              if(document.querySelector('#ok'))throw Error(document.querySelector('#inner p')?.textContent||'Dialog error');
              await sleep(50);
            }
            throw Error('Timed out waiting for studio');
          }
          async function run(){
            report('Opening studio');
            await until(()=>window.driftTransport && !loading && deck.buf && deck.stretch && art.length>=7);
            if(!ios || !isSecureContext || !deck.ctx.audioWorklet || presets.length!==28)throw Error('Studio initialization');
            document.querySelector('#splash')?.click();
            $('prefs').click();
            if(!$('reopen')||!inner.textContent.includes('Control Center')||$('tray'))throw Error('Settings');
            dialog.close();
            report('Playing demo');
            deck.play();await until(()=>deck.ctx.currentTime>0.15);deck.pause();
            report('Importing 48 kHz MP3 through AVFoundation');
            queue.push(await request('testImport'));
            if(!await loadTrack(queue.length-1,false,true) || deck.buf.sampleRate!==44100 || Math.abs(deck.buf.duration-42)>0.15)
              throw Error('Native audio import');
            const clip=deck.ctx.createBuffer(2,22050,44100);
            for(let i=0;i<2;i++)clip.copyToChannel(deck.buf.getChannelData(i).subarray(0,22050),i);
            await deck.load(clip);
            beatMap=analyze(clip);
            await applyEdit({start:0,end:.5,cuts:[[.2,.25]],fadeIn:.04,fadeOut:.05});
            if(Math.abs(deck.buf.duration-.45)>.001)throw Error('Trim and fade');
            params={...neutral,speed:1.05,pitch:1,eq:[0,0,0,0,2,-3,0,0,0,0],warmth:10,muffle:5};update();
            for(const ext of ['wav','flac','mp3','mp4']){
              report('Rendering '+ext);
              format=ext;exportDialog(false);
              await $('render').onclick();
              await until(()=>!locked&&!dialog.open);
            }
            queue.pop();await loadTrack(0);
            await sleep(700);
            report('PASS WebKit studio, demo, native import, effects, settings, WAV, FLAC, MP3, MP4 and isolated Library round trip','testDone');
          }
          window.addEventListener('load',()=>run().catch(failTest),{once:true});
        })()
        """#
        config.userContentController.addUserScript(WKUserScript(source:source,injectionTime:.atDocumentStart,forMainFrameOnly:true))
    }
}
#endif
