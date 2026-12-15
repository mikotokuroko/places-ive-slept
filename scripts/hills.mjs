// Original, deterministic ink landscape for the atlas masthead.
import { writeFileSync } from 'node:fs'

let seed = 17
function random() {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}

const elements = []
function ridge(profile, color, roughness) {
  const points = []
  function range([x,y],[x1,y1],variation) {
    if (x1-x < 1.8) { points.push([x,y]); return }
    const middle = [(x+x1)/2, (y+y1)/2 + (random()-0.5)*variation]
    range([x,y],middle,variation*0.65)
    range(middle,[x1,y1],variation*0.65)
  }
  for(let i=0;i<profile.length-1;i++) range(profile[i],profile[i+1],roughness)
  const path = points.map(([x,y]) => x.toFixed(1)+','+y.toFixed(1)).join(' ')
  elements.push('<path d="M'+path+' L364,137 -2,137Z" fill="'+color+'"/>')
  return points
}

function pines(points,color,factor=1) {
  const p=[]
  for(const [x,y] of points) {
    if (random()>0.43 || x<120) continue
    const size = (3 + 11*random()**2)*factor
    const a = (n) => n.toFixed(1)
    p.push('M'+a(x-size*0.12)+','+a(y+1)+'l'+a(size*0.12)+',-'+a(size+1)+' '+a(size*0.12)+','+a(size+1)+'z')
  }
  elements.push('<path fill="'+color+'" d="'+p.join(' ')+'"/>')
}

elements.push('<circle cx="257" cy="50" r="25" fill="#cc9145"/>')
ridge([[0,98],[74,82],[119,90],[168,64],[189,75],[204,69],[216,72],[250,53],[263,63],[282,46],[297,53],[333,24],[366,43]],'#e1d8cc',9)
ridge([[0,104],[65,99],[138,87],[163,90],[188,79],[215,89],[239,71],[261,78],[280,68],[305,48],[314,58],[336,46],[366,31]],'#c3baa3',9)
elements.push('<path d="M95,76h159l-93,3z M260,69h103l-72,2z" fill="#fffdf7" opacity=".5"/>')
ridge([[0,113],[103,82],[139,92],[169,73],[183,76],[201,96],[221,89],[237,93],[251,84],[267,87],[305,67],[317,73],[337,59],[350,66],[366,59]],'#a39d80',10)
elements.push('<path d="M115 93h159l-113 3zM193 100h145l-81 2z" fill="#f8f5ec" opacity=".7"/>')
pines(ridge([[0,125],[101,108],[133,96],[146,101],[154,99],[180,110],[194,104],[219,109],[260,94],[294,96],[318,86],[336,76],[354,85],[366,72]],'#797454',6),'#797454',0.58)
elements.push('<path d="M0 111h365v25H0z" fill="#e3decc"/>')
for(let i=0;i<48;i++){
  const x=Math.round(120+random()*245),y=Math.round(113+random()*21)
  elements.push('<path d="M'+x+' '+y+'h'+Math.ceil(random()*27)+'" stroke="#bab099" stroke-width=".6"/>')
}
const shore = ridge([[0,145],[132,144],[165,136],[224,128],[259,115],[283,113],[291,108],[317,104],[327,96],[345,95],[366,82]],'#575342',6)
pines(shore.filter(([x])=>x>277),'#575342',0.96)
const near = ridge([[0,154],[288,145],[320,123],[347,119],[366,111]],'#383726',4)
pines(near.filter(([x])=>x>319),'#383726',1.35)
elements.push('<g stroke="#5a5645" stroke-linecap="round" fill="none" stroke-width="1.15"><path d="M186 40q5 0 7 3 1-4 6-6M201 48q3-1 5 1 1-3 4-4M210 33q3 0 5 2 1-3 4-4"/></g>')
const out = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 136"><defs><linearGradient id="h"><stop stop-color="#fbf9f4" offset=".22"/><stop stop-color="#fbf9f4" stop-opacity="0" offset=".68"/></linearGradient></defs>'+elements.join('')+'<rect width="360" height="136" fill="url(#h)"/></svg>'
writeFileSync('public/assets/hills.svg',out+'\n')

const night = {
  '#fbf9f4':'#18191b', '#cc9145':'#f6dfbd', '#e1d8cc':'#2a313a',
  '#c3baa3':'#3b4755','#a39d80':'#536474','#797454':'#3a4857',
  '#e3decc':'#42515c','#bab099':'#62717d','#575342':'#26313e',
  '#383726':'#1b242d','#5a5645':'#b9bfc2','#fffdf7':'#707b86','#f8f5ec':'#7a8592',
}
writeFileSync('public/assets/hills-night.svg',out.replace(/#[0-9a-f]{6}/g,hex=>night[hex] ?? hex)+'\n')
