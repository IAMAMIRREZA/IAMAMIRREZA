/* Offline QR Model 2 encoder, byte mode, versions 1–5 / error correction L.
 * Original implementation for this project. One RS block at these versions.
 * Deliberately rejects oversized/non-ASCII URLs rather than drawing fake QR.
 * No requests, tracking, remote images or covering logos. */
(function(root){
  'use strict'
  const specs=[[26,19],[44,34],[70,55],[100,80],[134,108]]
  const exp=new Uint8Array(512),log=new Uint8Array(256)
  let x=1;for(let i=0;i<255;i++){exp[i]=x;log[x]=i;x<<=1;if(x&256)x^=0x11d}for(let i=255;i<512;i++)exp[i]=exp[i-255]
  const mul=(a,b)=>a&&b?exp[log[a]+log[b]]:0
  function parity(data,len){let gen=[1];for(let i=0;i<len;i++){const out=Array(gen.length+1).fill(0);gen.forEach((v,j)=>{out[j]^=v;out[j+1]^=mul(v,exp[i])});gen=out}const rem=Array(len).fill(0);data.forEach(v=>{const f=v^rem.shift();rem.push(0);for(let j=0;j<len;j++)rem[j]^=mul(gen[j+1],f)});return rem}
  const mask=(k,r,c)=>[ (r+c)%2===0,r%2===0,c%3===0,(r+c)%3===0,(Math.floor(r/2)+Math.floor(c/3))%2===0,(r*c)%2+(r*c)%3===0,((r*c)%2+(r*c)%3)%2===0,((r*c)%3+(r+c)%2)%2===0 ][k]
  function format(m,k){const n=m.length;let d=(8|k)<<10;for(let i=14;i>=10;i--)if((d>>>i)&1)d^=0x537<<(i-10);const bits=(((8|k)<<10)|d)^0x5412
    for(let i=0;i<15;i++){const v=!!((bits>>>i)&1);if(i<6)m[i][8]=v;else if(i<8)m[i+1][8]=v;else m[n-15+i][8]=v;if(i<8)m[8][n-i-1]=v;else if(i===8)m[8][7]=v;else m[8][14-i]=v}m[n-8][8]=true
  }
  function penalty(m){const n=m.length;let score=0,dark=0
    for(let r=0;r<n;r++)for(let c=0;c<n;c++){if(m[r][c])dark++;if(r+1<n&&c+1<n&&m[r][c]===m[r+1][c]&&m[r][c]===m[r][c+1]&&m[r][c]===m[r+1][c+1])score+=3}
    for(let axis=0;axis<2;axis++)for(let p=0;p<n;p++){const line=Array.from({length:n},(_,q)=>axis?m[q][p]:m[p][q]);let run=1;for(let i=1;i<=n;i++){if(i<n&&line[i]===line[i-1])run++;else{if(run>=5)score+=run-2;run=1}}const str=line.map(v=>v?'1':'0').join('');for(let i=0;i<=n-11;i++)if(str.slice(i,i+11)==='00001011101'||str.slice(i,i+11)==='10111010000')score+=40}
    return score+Math.floor(Math.abs(dark*100/(n*n)-50)/5)*10
  }
  function encode(text){text=String(text);if(!/^[\x20-\x7e]*$/.test(text))throw new Error('QR expects an ASCII URL; encode non-ASCII URL components first.')
    let version=specs.findIndex(s=>text.length*8+12<=s[1]*8)+1;if(!version)throw new Error('This offline QR supports URLs up to 106 bytes. Use a shorter address.')
    const [total,capacity]=specs[version-1],bits=[];const add=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push((v>>>i)&1)};add(4,4);add(text.length,8);for(let i=0;i<text.length;i++)add(text.charCodeAt(i),8);for(let i=0;i<4&&bits.length<capacity*8;i++)bits.push(0);while(bits.length%8)bits.push(0);const data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((v,b)=>(v<<1)|b,0));while(data.length<capacity)data.push(data.length%2===Math.ceil(bits.length/8)%2?0xec:0x11)
    const code=data.concat(parity(data,total-capacity)),n=version*4+17
    const base=Array.from({length:n},()=>Array(n).fill(null))
    function finder(row,col){for(let r=-1;r<=7;r++)for(let c=-1;c<=7;c++){if(row+r<0||row+r>=n||col+c<0||col+c>=n)continue;base[row+r][col+c]=(r>=0&&r<=6&&(c===0||c===6))||(c>=0&&c<=6&&(r===0||r===6))||(r>=2&&r<=4&&c>=2&&c<=4)}}
    finder(0,0);finder(n-7,0);finder(0,n-7)
    if(version>1){const a=n-7;for(let r=-2;r<=2;r++)for(let c=-2;c<=2;c++)base[a+r][a+c]=Math.max(Math.abs(r),Math.abs(c))!==1}
    for(let i=8;i<n-8;i++){if(base[i][6]===null)base[i][6]=i%2===0;if(base[6][i]===null)base[6][i]=i%2===0}
    let best=null,cost=Infinity
    for(let k=0;k<8;k++){const m=base.map(r=>r.slice());format(m,k);let bit=0,row=n-1,dir=-1
      for(let col=n-1;col>0;col-=2){if(col===6)col--;while(true){for(let c=col;c>col-2;c--)if(m[row][c]===null){let v=bit<code.length*8?!!((code[bit>>>3]>>>(7-(bit&7)))&1):false;bit++;if(mask(k,row,c))v=!v;m[row][c]=v}row+=dir;if(row<0||row>=n){row-=dir;dir=-dir;break}}}
      const p=penalty(m);if(p<cost){cost=p;best=m}}
    return best
  }
  function draw(canvas,text,options){options=options||{};const color=options.color||'#17212b';if(!/^#[0-9a-f]{6}$/i.test(color))throw new Error('Choose a valid QR color.')
    const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));if(.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]>.18)throw new Error('Choose a darker QR color for reliable scanning.')
    const m=encode(text),n=m.length,scale=Math.max(4,Math.floor((options.size||384)/(n+8)));canvas.width=canvas.height=scale*(n+8);const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle=color;for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(m[r][c])ctx.fillRect((c+4)*scale,(r+4)*scale,scale,scale);return m
  }
  root.QR14024={encode,draw};if(typeof module==='object'&&module.exports)module.exports=root.QR14024
})(typeof window==='undefined'?globalThis:window)
