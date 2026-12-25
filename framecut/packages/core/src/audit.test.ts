import * as require_fs from 'node:fs';
import { test } from 'vitest';
import * as c from './index';
import { FLICKS_PER_SECOND as S } from './time';
const ctx = () => { let n=0; return { createId: () => 'i'+n++, now: new Date(0) }; };
const vid = (sec: number): c.Asset => ({ id:'v', name:'v.mp4', bytes:1, kind:'video', duration: c.secondsToFlicks(sec), width:1920, height:1080, averageFrameRate:30, videoCodec:'x', audio:{codec:'a',channels:2,sampleRate:48000}});
const r = (k: string) => c.parseFrameRateKey(k)!;
function start(rate: string, sec=10){
  let s = c.createEditState(c.createProject({name:'p', settings:{frameRate:r(rate)}}, ctx()));
  s = c.execute(s,{type:'assets.add',payload:{assets:[vid(sec)]}});
  return s;
}
const add = (s: c.EditState, id: string, st: number) => { const t=s.document.tracks[1]!; const a=s.document.assets.v!;
  return c.execute(s,{type:'clips.add',payload:{items:[{trackId:t.id, clip:c.createMediaClip({id, assetId:'v', ...c.initialTiming(a, st, s.document.settings.frameRate)})}]}}); };
test('fuzz invariants', () => {
  const found = new Map<string,string>();
  let seed=1; const rnd=()=>{ seed=(seed*1103515245+12345)&0x7fffffff; return seed/0x7fffffff; };
  const pick=<T,>(l: readonly T[])=>l[Math.floor(rnd()*l.length)]!;
  for (let run=0; run<1500; run++){
    let s=start(c.frameRateKey(pick(c.FRAME_RATES)), pick([0.05,1,3.3,10]));
    const log:string[]=[]; let id=0;
    s=add(s,'c'+id++,0);
    for (let k=0;k<25;k++){
      const doc=s.document; const rate=doc.settings.frameRate; const fr=c.frameDuration(rate);
      const clips=doc.tracks.flatMap(t=>t.clips); const dur=c.projectDuration(doc);
      const cl=clips.length?pick(clips):undefined; const time=Math.floor(rnd()*(dur/fr+5))*fr;
      let cmd: c.Command|undefined;
      switch(Math.floor(rnd()*9)){
        case 0: s=add(s,'c'+id++,time); log.push('add '+time/fr); break;
        case 1: if(cl) cmd={type:'clips.split',payload:{time: cl.start+Math.floor(rnd()*cl.duration/fr)*fr,splits:[{clipId:cl.id,newId:'c'+id++}]}}; break;
        case 2: if(cl) cmd={type:'clips.trim',payload:{clipId:cl.id,edge:pick(['start','end']),time:cl.start+Math.floor((rnd()*1.4-.2)*cl.duration/fr)*fr}}; break;
        case 3: if(cl) cmd={type:'clips.setSpeed',payload:{clipId:cl.id,speed:pick([.1,.5,.333,1,1.7,2,10])}}; break;
        case 4: cmd={type:'project.updateSettings',payload:{frameRate:{...pick(c.FRAME_RATES)}}}; break;
        case 5: if(cl) cmd={type:'clips.move',payload:{moves:[{clipId:cl.id,trackId:doc.tracks[1]!.id,start:time}]}}; break;
        case 6: if(cl) cmd={type:'transitions.set',payload:{from:cl.id,type:'dissolve',duration:S}}; break;
        case 7: if(cl) cmd={type:'clips.setFade',payload:{clipId:cl.id,edge:pick(['fadeIn','fadeOut']),duration:Math.floor(rnd()*S)}}; break;
        case 8: if(cl) cmd={type:'keyframes.add',payload:{clipId:cl.id,property:'x',time}}; break;
      }
      if(cmd){ const before=s; s=c.execute(s,cmd); log.push(cmd.type+' '+JSON.stringify(cmd.payload));
        if (s!==before && JSON.stringify(c.undo(s).document)!==JSON.stringify(before.document)) { const kk='undo '+cmd.type; if(!found.has(kk)) found.set(kk,log.slice(-4).join('\n   ')); }
      }
      const p=c.parseProjectDocument(JSON.parse(JSON.stringify(s.document)));
      if(!p.ok){ const kk=p.detail.replace(/\d+/g,'#').slice(0,90)+' <= '+(cmd?.type??'add'); if(!found.has(kk)) found.set(kk,'fps '+c.frameRateKey(rate)+'\n   '+log.slice(-6).join('\n   ')); break; }
      // frames off-grid
      const g=c.frameDuration(s.document.settings.frameRate);
      for(const t of s.document.tracks) for(const x of t.clips) if(x.start%g||x.duration%g){ found.set('grid','x'); }
    }
  }
  require_fs.writeFileSync('/tmp/claude-0/s/001753190353/scratchpad/fuzz.txt',[...found].map(([k,v])=>'## '+k+'\n   '+v).join('\n'));
});
