// Compiled only for the isolated Windows QA executable.
#if TEST
using System;
using System.Collections.Generic;
using System.IO;
using System.Diagnostics;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
partial class Studio {
    // Query individual handles. Framework Process.PrivateMemorySize64 can take a
    // system-wide snapshot for every PID and distort the benchmark on low RAM.
    [StructLayout(LayoutKind.Sequential)]
    struct MemoryCounters {
        public uint cb, faults;
        public UIntPtr peakWorkingSet, workingSet, peakPaged, paged, peakNonPaged,
            nonPaged, pageFile, peakPageFile, privateUsage;
    }
    [DllImport("psapi.dll")]
    static extern bool GetProcessMemoryInfo(IntPtr handle, out MemoryCounters counters, uint size);
    [DllImport("kernel32.dll")]
    static extern IntPtr OpenProcess(uint access,bool inherit,int id);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr handle);
    async Task Benchmark(){
        var web=view.CoreWebView2;
        var samples=new List<long>();
        var timer=new Timer{Interval=500};
        Action sample=()=>{
            long bytes=0;
            var ids=web.Environment.GetProcessInfos().Select(x=>x.ProcessId).ToList();
            using(var self=Process.GetCurrentProcess())ids.Add(self.Id);
            foreach(int pid in ids){
                var h=OpenProcess(0x1000,false,pid); // PROCESS_QUERY_LIMITED_INFORMATION
                if(h==IntPtr.Zero)continue;
                try{
                    MemoryCounters m;
                    if(GetProcessMemoryInfo(h,out m,(uint)Marshal.SizeOf(typeof(MemoryCounters))))
                        bytes+=(long)m.privateUsage.ToUInt64();
                }finally{CloseHandle(h);}
            }
            samples.Add(bytes);
        };
        timer.Tick+=(s,e)=>sample();
        Action<string,string> record=(stage,details)=>{
            sample();
            File.AppendAllText("benchmark.jsonl",json.Serialize(new{stage,details=json.DeserializeObject(details),
                count=samples.Count,medianMiB=Math.Round(samples.OrderBy(x=>x).ElementAt(samples.Count/2)/1048576.0,1),
                peakMiB=Math.Round(samples.Max()/1048576.0,1)})+"\n");
            samples.Clear();
        };
        try{
            await WaitForCheck("!loading && deck.length>40 && art.length===7 && !document.getElementById('splash')","demo",60000);
            if(File.Exists("low-memory.flag")){
                await web.ExecuteScriptAsync("$('prefs').click();$('previewMode').value='low';$('previewMode').dispatchEvent(new Event('change'));dialog.close()");
                await WaitForCheck("previewMode==='low' && compactMemory && !dialog.open && $('dust').width===$('dust').clientWidth","low-memory preview");
            }
            await web.ExecuteScriptAsync("volume(0);$('play').click()");
            await WaitForCheck("deck.time>1 && Math.max(...bins)>0","playback",45000);
            timer.Start();
            await web.ExecuteScriptAsync(@"(()=>{
                const ctx=deck.ctx, t0=performance.now(), start=ctx.currentTime, gaps=[];
                const stats=ctx.playbackStats, glitches=stats?.underrunEvents;
                let prev=t0;
                function next(){
                    const t=performance.now();
                    gaps.push(t-prev); prev=t;
                    if(t-t0<8000)return requestAnimationFrame(next);
                    gaps.sort((a,b)=>a-b);
                    window.perfPlay={width:innerWidth,height:innerHeight,dpr:devicePixelRatio,overlay:$('dust').width,ramClass:navigator.deviceMemory,previewMode,
                        ms:t-t0, audioSeconds:ctx.currentTime-start, underruns:glitches==null?null:stats.underrunEvents-glitches,
                        fps:gaps.length*1000/(t-t0),p95ms:gaps[Math.floor(.95*gaps.length)],
                        stalls50:gaps.filter(x=>x>50).length};
                    deck.pause();transport();
                }
                requestAnimationFrame(next);
            })()");
            await WaitForCheck("!!window.perfPlay","preview timing",45000);
            record("playback",await web.ExecuteScriptAsync("window.perfPlay"));
            int duration=File.Exists("seconds.flag")?Int32.Parse(File.ReadAllText("seconds.flag").Trim()):5;
            if(duration<5||duration>30)throw new Exception("Invalid test duration");
            paths.Add(Path.GetFullPath("sample.wav"));
            await web.ExecuteScriptAsync("changeArt(2);addTracks([{key:0,name:'Benchmark',format:'WAV'}])");
            await WaitForCheck("!loading && index===1 && Math.abs(deck.length-"+duration+")<0.05 && $('back').children.length===1","import",60000);
            await Task.Delay(800);
            foreach(int height in new[]{720,1080}){
                samples.Clear();
                await web.ExecuteScriptAsync(@"(()=>{
                    window.perfExport=null;format='mp4';exportDialog();
                    $('quality').value='"+height+@"';
                    const t=performance.now();
                    $('render').onclick().then(()=>window.perfExport={ms:performance.now()-t,sourceSeconds:deck.length,encoder:renderStats.encoder,success:!!$('done'),shared:typeof mediaBytes!=='undefined' && !!mediaBytes});
                })()");
                await WaitForCheck("!!window.perfExport","encoding",480000*((duration+4)/5));
                if(await web.ExecuteScriptAsync("window.perfExport.success")!="true")throw new Exception("Benchmark export failed");
                record(height+"p",await web.ExecuteScriptAsync("window.perfExport"));
                await web.ExecuteScriptAsync("dialog.close()");
            }
        }finally{timer.Stop();timer.Dispose();}
        Abort();Close();
    }
}
#endif
