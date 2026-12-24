/* siavash.html live ads chart (stacked revenue by channel, scrubbable). */
(function(){var el=document.querySelector('.adx');if(!el)return;
var RM=matchMedia('(prefers-reduced-motion: reduce)').matches,N=30,W=600,H=180;
var s=7;function r(){s=(s*16807)%2147483647;return s/2147483647}
var CH=[[140,3.4],[105,4.1],[55,2.2],[25,1.6]],D=[];
for(var d=0;d<N;d++){var row=[];CH.forEach(function(c,i){var sp=c[0]*(1+d*.012)*(0.9+r()*.2),ro=c[1]*(0.92+r()*.16)*(1+Math.sin(d/4+i)*.06);row.push([sp,sp*ro])});D.push(row)}
var sum=function(row){return row.reduce(function(a,v){return[a[0]+v[0],a[1]+v[1]]},[0,0])};D.forEach(function(row,d){var t=sum(row),kr=3.5*(d==N-1?1:.96+r()*.08)/(t[1]/t[0]);row.forEach(function(v){v[1]*=kr})});var ks=44000/sum(D[N-1])[1];D.forEach(function(row){row.forEach(function(v){v[0]*=ks;v[1]*=ks})});
var stk=D.map(function(row){var a=0;return row.map(function(v){a+=v[1];return a})}),mx=Math.max.apply(null,stk.map(function(x){return x[3]}))*1.12;
var X=function(d){return d/(N-1)*W},Y=function(v){return H-v/mx*H};
function line(i){return stk.map(function(x,d){return(d?'L':'M')+X(d).toFixed(1)+' '+Y(x[i]).toFixed(1)}).join('')}
function area(i){var top=line(i),bot='';for(var d=N-1;d>=0;d--)bot+='L'+X(d).toFixed(1)+' '+Y(i?stk[d][i-1]:0).toFixed(1);return top+bot+'Z'}
el.querySelectorAll('.adx-l').forEach(function(p){p.setAttribute('d',line(+p.dataset.s))});
el.querySelectorAll('.adx-a').forEach(function(p){p.setAttribute('d',area(+p.dataset.s))});
var cur=el.querySelector('.adx-cur'),dd=el.querySelector('[data-d]'),k=function(n){return el.querySelector('[data-k='+n+']')},lg=el.querySelectorAll('[data-c]');
var m=function(v){return '$'+Math.round(v).toLocaleString('en-US')};
function show(f){var d=Math.max(0,Math.min(N-1,Math.round(f*(N-1)))),row=D[d],sp=0,rv=0;row.forEach(function(v,i){sp+=v[0];rv+=v[1];lg[i].textContent=m(v[1])});
k('rev').textContent=m(rv);k('sp').textContent=m(sp);k('ro').textContent=(rv/sp).toFixed(2)+'x';dd.textContent=d+1;cur.style.left=(f*100)+'%'}
show(1);if(RM){el.classList.add('on');return}
var t0=0,raf=0,hov=null,vis=false;
function loop(t){if(!t0)t0=t;var f=hov!=null?hov:((t-t0)/9000)%1;show(f);raf=requestAnimationFrame(loop)}
var c=el.querySelector('.adx-c');c.addEventListener('pointermove',function(e){var b=c.getBoundingClientRect();hov=Math.max(0,Math.min(1,(e.clientX-b.left)/b.width))});c.addEventListener('pointerleave',function(){hov=null});
new IntersectionObserver(function(e){var v=e[0].isIntersecting;if(v&&!vis){vis=true;el.classList.add('on');setTimeout(function(){t0=0;raf=requestAnimationFrame(loop)},1800)}else if(!v&&vis){vis=false;cancelAnimationFrame(raf)}}).observe(el)})();
