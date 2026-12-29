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
            guard let video = try await asset.loadTracks(withMediaType:.video).first else {
                throw DriftError("Missing video track.")
            }
            // Measure the file's individual presentation times. An H.264
            // reader can return frames in decoding order, so sort them first.
            let size = try await video.load(.naturalSize)
            let nominal = try await video.load(.nominalFrameRate)
            let reader = try AVAssetReader(asset:asset)
            let samples = AVAssetReaderTrackOutput(track:video,outputSettings:nil)
            reader.add(samples)
            guard reader.startReading() else { throw DriftError("Cannot read exported samples.") }
            var stamps = [Double]()
            while let sample = samples.copyNextSampleBuffer() {
                stamps.append(CMSampleBufferGetPresentationTimeStamp(sample).seconds)
            }
            stamps.sort()
            // 450 ms of audio at 1.05x needs ceil(0.45 / 1.05 * 24) frames.
            let cadence = stamps.enumerated().allSatisfy { index,time in
                abs(time - Double(index)/24) < 0.002
            }
            let message = "Video \(size.width)x\(size.height) nominal \(nominal), \(stamps.count) frames, PTS \(stamps.prefix(12))"
            let dir = files.urls(for:.documentDirectory,in:.userDomainMask)[0]
            try Data((message+"\n").utf8).write(to:dir.appendingPathComponent("frames.txt"),options:.atomic)
            guard reader.status == .completed, size.width == 1280, size.height == 720,
                  abs(nominal - 24) < 0.5, stamps.count == 11, cadence else {
                throw DriftError(message)
            }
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
          async function until(ready,stage='studio'){
            for(let i=0;i<1200;i++){
              if(ready())return;
              if(document.querySelector('#ok'))throw Error(document.querySelector('#inner p')?.textContent||'Dialog error');
              await sleep(50);
            }
            throw Error('Timed out waiting for '+stage+' ('+deck.ctx.state+')');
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
            // Follow the normal play button path, including AVAudioSession activation.
            const started=deck.ctx.currentTime;
            $('play').click();
            await until(()=>deck.playing&&deck.ctx.state==='running'&&deck.ctx.currentTime>started+.15,'demo audio');
            $('play').click();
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
            for(const ext of ['wav','flac','mp3','m4a','mp4']){
              report('Rendering '+ext);
              format=ext;exportDialog(false);
              if(ext==='mp4'){
                $('fps').value='24';
                v25.lyrics=lyrics25('[00:00.00] Test words');v25.wordHighlight=true;
              }
              await $('render').onclick();
              if($('ok'))throw Error(inner.querySelector('p')?.textContent||'Export failed');
              await until(()=>!locked&&!dialog.open,ext+' export');
            }
            v25.lyrics=[];
            queue.pop();await loadTrack(0);
            await sleep(700);
            report('PASS WebKit studio, demo, native import, effects, settings, WAV, FLAC, MP3, AAC, 24 fps MP4 and isolated Library round trip','testDone');
          }
          window.addEventListener('load',()=>run().catch(failTest),{once:true});
        })()
        """#
        config.userContentController.addUserScript(WKUserScript(source:source,injectionTime:.atDocumentStart,forMainFrameOnly:true))
    }
}
#endif
