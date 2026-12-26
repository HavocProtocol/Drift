module.exports=async p=>{
await p.waitForSelector('#play:enabled',{timeout:30000});await p.waitForTimeout(2200);console.log(await p.evaluate(()=>[beatMap.hits.length,typeof VideoEncoder]));await p.screenshot({path:'w.png'});
await p.click('#soundsTab');await p.waitForTimeout(500);await p.screenshot({path:'sounds.png'});
await p.click('[data-i="9"]');await p.setViewportSize({width:393,height:850});await p.waitForTimeout(410);await p.screenshot({path:'phoneP.png'});
await p.click('#studioTab');await p.waitForTimeout(480);await p.screenshot({path:'phone.png'});await p.click('#shelfTab');await p.waitForTimeout(430);await p.screenshot({path:'phoneL.png'});
await p.setViewportSize({width:392,height:126});await p.evaluate(()=>setMini(true));await p.waitForTimeout(710);await p.screenshot({path:'mini.png'});
}
