// Dibuja los vídeos del proyecto de ejemplo: `node escenas.mjs <escena>`. La música sale de `musica.py`.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const W = 1280,
  H = 720,
  FPS = 25,
  SECS = 6;
const common = `precision highp float;uniform float t;uniform vec2 r;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float hs(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*n(p);p=p*2.03+17.1;a*=.5;}return s;}
vec3 grade(vec3 c,vec2 u){c*=1.-.35*dot(u-.5,u-.5)*2.;c+=(h(gl_FragCoord.xy+t)-.5)*.012;return c;}
`;
const scenes = {
  atardecer: `void main(){vec2 u=gl_FragCoord.xy/r;float a=r.x/r.y;vec2 p=vec2(u.x*a,u.y);
vec3 c=mix(vec3(.98,.55,.25),vec3(.16,.12,.34),smoothstep(.3,1.,u.y));
c=mix(c,vec3(1.,.78,.45),exp(-abs(u.y-.42)*7.)*.7);
vec2 s=vec2(a*.62,.5+t*.006);float d=length(p-s);c+=vec3(1.,.6,.25)*.09/(d+.06);c=mix(c,vec3(1.,.93,.75),smoothstep(.075,.071,d));
float cl=fb(vec2(p.x*1.6+t*.05,u.y*7.));c=mix(c,vec3(1.,.5,.38),smoothstep(.52,.8,cl)*smoothstep(.45,.7,u.y)*.65);
for(int i=0;i<5;i++){float f=float(i);float y=.44-f*.085+.17*(fb(vec2(p.x*(.9+f*.35)+f*9.+t*(.03+f*.035),f))-.5)+.03*sin(p.x*2.+f*2.);
vec3 hc=mix(vec3(.78,.36,.34),vec3(.07,.04,.13),pow(f/4.,.7));hc+=vec3(.35,.16,.06)*smoothstep(.05,0.,y-u.y)*(1.-f/4.);
c=mix(c,hc,smoothstep(.0,.0025,y-u.y));}
gl_FragColor=vec4(grade(c,u),1);}`,
  mar: `void main(){vec2 u=gl_FragCoord.xy/r;float a=r.x/r.y;vec2 p=vec2(u.x*a,u.y);float hz=.52;vec3 c;vec2 m=vec2(a*.4,.8);
if(u.y>hz){c=mix(vec3(.10,.30,.42),vec3(.01,.03,.10),smoothstep(hz,1.,u.y));float st=hs(floor(gl_FragCoord.xy/2.));c+=step(.9985,st)*(.5+.5*sin(t*3.+st*9e3))*smoothstep(.6,.8,u.y);
float d=length(p-m);c+=vec3(.55,.75,.9)*.02/(d+.05);c=mix(c,vec3(.95,.97,.92)-.12*fb(p*30.),smoothstep(.05,.048,d));
c=mix(c,vec3(.35,.5,.6),smoothstep(.5,.9,fb(vec2(p.x*1.5-t*.04,u.y*9.)))*.35);}
else{float z=1./(hz-u.y+.012);vec2 q=vec2((p.x-a*.4)*z*.35,z*.6+t*.5);float w=fb(q*vec2(2.2,3.))+.5*fb(q*vec2(5.,9.)+t*.6);
c=mix(vec3(.01,.05,.10),vec3(.05,.22,.32),w*.7+.1*u.y);float g=exp(-pow((p.x-m.x)/(.05+.42*(hz-u.y)),2.));
c+=vec3(.75,.9,.95)*g*smoothstep(.72,1.05,w)*1.1;c+=vec3(.1,.3,.35)*exp(-(hz-u.y)*30.)*.5;}
gl_FragColor=vec4(grade(c,u),1);}`,
  ciudad: `void main(){vec2 u=gl_FragCoord.xy/r;float a=r.x/r.y;vec2 p=vec2(u.x*a,u.y);
vec3 c=mix(vec3(.05,.02,.09),vec3(.02,.05,.12),u.y);
for(int L=0;L<4;L++){float f=float(L);float sc=2.5+f*1.7;vec2 q=p*sc+vec2(t*(.32-.06*f),f*3.7+sin(t*.4+f)*.08);vec2 id=floor(q);
for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){vec2 k=id+vec2(x,y);float e=h(k+f*31.);if(e<.45)continue;vec2 o=k+vec2(h(k+1.3),h(k+7.7));
float R=.22+.34*h(k+3.1);float d=length(q-o);float b=smoothstep(R,R-.05,d)*(.45+.55*smoothstep(R*.5,R,d));
float hue=h(k+5.5);vec3 lc=hue<.4?vec3(1.,.55,.15):hue<.62?vec3(1.,.18,.38):hue<.85?vec3(.15,.75,.95):vec3(.95,.9,.75);
c+=lc*b*(.30-.045*f)*(.75+.25*sin(t*2.*e+e*40.));}}
float b=0.;gl_FragColor=vec4(grade(1.-exp(-c*1.7),u),1);}`,
  aurora: `void main(){vec2 u=gl_FragCoord.xy/r;float a=r.x/r.y;vec2 p=vec2(u.x*a,u.y);
vec3 c=mix(vec3(.03,.07,.14),vec3(.01,.01,.05),u.y);float st=hs(floor(gl_FragCoord.xy/2.));c+=step(.998,st)*(.4+.6*fract(st*7e3))*vec3(.9,.95,1.);
for(int i=0;i<4;i++){float f=float(i);float x=p.x*1.1+f*.7;float y=.42+f*.07+.2*(fb(vec2(x*1.2+t*.07,f*4.+t*.05))-.45);
float v=u.y-y;float ray=.45+.75*n(vec2(x*16.+t*.5,f*5.))*n(vec2(x*5.-t*.3,f));float b=step(0.,v)*exp(-v*5.5)*ray+smoothstep(-.03,0.,v)*step(v,0.)*ray;
c+=mix(vec3(.12,.95,.55),vec3(.55,.18,.85),smoothstep(0.,.38,v))*b*(.5-.07*f);}
float m=.3+.2*(fb(vec2(p.x*2.2+t*.015,3.))-.3);c=mix(c,vec3(.015,.03,.06)+vec3(.05,.12,.12)*fb(p*14.)*smoothstep(.12,0.,m-u.y),smoothstep(0.,.003,m-u.y));
gl_FragColor=vec4(grade(c,u),1);}`,
};
(async () => {
  const name = process.argv[2];
  const b = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const p = await b.newPage();
  await p.evaluate(
    ({ f, W, H }) => {
      const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
      const g = c.getContext('webgl', { preserveDrawingBuffer: true });
      const s = (t, x) => {
        const o = g.createShader(t);
        g.shaderSource(o, x);
        g.compileShader(o);
        if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(o));
        return o;
      };
      const P = g.createProgram();
      g.attachShader(
        P,
        s(g.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}'),
      );
      g.attachShader(P, s(g.FRAGMENT_SHADER, f));
      g.linkProgram(P);
      g.useProgram(P);
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
      g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
      g.enableVertexAttribArray(0);
      g.bindAttribLocation(P, 0, 'a');
      g.vertexAttribPointer(g.getAttribLocation(P, 'a'), 2, g.FLOAT, false, 0, 0);
      g.uniform2f(g.getUniformLocation(P, 'r'), W, H);
      const T = g.getUniformLocation(P, 't');
      window.draw = (t) => {
        g.uniform1f(T, t);
        g.drawArrays(g.TRIANGLES, 0, 3);
        return c.toDataURL('image/jpeg', 0.95).slice(23);
      };
    },
    { f: common + scenes[name], W, H },
  );
  if (process.argv[3]) {
    writeFileSync(name + '.jpg', Buffer.from(await p.evaluate(() => draw(2)), 'base64'));
    return b.close();
  }
  const ff = spawn(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-framerate',
      FPS,
      '-c:v',
      'mjpeg',
      '-i',
      '-',
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '27',
      '-pix_fmt',
      'yuv420p',
      '-g',
      '50',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-vf',
      'scale=out_color_matrix=bt709:out_range=tv',
      '-movflags',
      '+faststart',
      name + '.mp4',
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  for (let i = 0; i < FPS * SECS; i++) {
    if (!ff.stdin.write(Buffer.from(await p.evaluate((t) => draw(t), i / FPS), 'base64')))
      await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  await b.close();
})();
