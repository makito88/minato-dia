// 取引の相談窓口 第6回（2026-12-12）：引き受けるときの見込みと、続けているときの実際の結果がそろうこと
//  ・販売：平日と土日の両方のもうけ（sellWeek）。数がそのまま届いた日の実際のお金（dealMoney）と同じ
//  ・配送：見込みの便は、実際に積む便（binFor）と同じ。費用は配送会社の1日の計算をこの荷物ありとなしで回した差（haulMargin）。
//    見込みが黒字なのに、同じ日の実際が赤字になる相談はない（荷物の数のゆれと、自社で運べない荷物は除く）
//  ・binOf と margin を渡さなければ、haulOutlook は前と同じ
const assert=require('node:assert/strict');
for(const f of ['factory-core','bread-core','sand-loaf','sand-core','donut-core','bento-core','center-core','haiso-core','factory-night','deals-core'])require('../js/'+f+'.js');
const D=require('../data/factory.json'),K=require('../data/kiosk.json'),Mk=require('../data/minato-store.json'),H=require('../data/haiso.json'),CCF=require('../data/center.json'),cfg=require('../data/deals.json');
const {CenterCore:C,HaisoCore:HC,FactoryNight:FN,DealsCore:DC}=globalThis;
const pr=Object.fromEntries([...Mk.products,...K.products].map(p=>[p.id,p])),cat=DC.catalog(FN.kioskMap(D),pid=>pr[pid]);
const ownF=p=>DC.ownDeliverFare(H,p);

// 1) 販売：平日・土日のもうけ＝その数がそのまま届いた日の dealMoney。ならした1日＝(平日×5＋土日×2)/7
let sells=0,weRed=0;const lines=new Set();
for(let d=1;d<=300;d++)for(const o of DC.offersOn(cfg,cat,4242,d)){if(o.kind!=='sell')continue;sells++;lines.add(o.line);
  const wk=DC.sellWeek(cfg,o,ownF),c={of:DC.snap(o)};
  for(const we of [false,true]){const it={};for(const i of o.items){const q=we?i.we:i.wd;if(q>0)it[i.pid]=[q,q];}
    const fee=o.hand==='deliver'&&DC.qtyOf(o,we)>0?ownF(DC.qtyOf(o,we)):undefined,a=DC.dealMoney(cfg,c,it,fee),w=wk[we?'we':'wd'];
    if(DC.qtyOf(o,we)>0)assert.equal(a.profit,w.profit,`${o.id} ${we?'土日':'平日'}：見込みと実際が同じ`);}
  assert.equal(wk.avg,Math.round((wk.wd.profit*5+wk.we.profit*2)/7));if(wk.wd.profit>0&&wk.we.profit<0)weRed++;}
assert.ok(['rice','bread','sand','donut','bento'].every(L=>lines.has(L)),'おにぎり・パン・サンド・ドーナツ・お弁当の相談がある');
console.log(`  販売の相談 ${sells}件：見込みと実際は同じ。平日は黒字で土日だけ赤字の相談 ${weRed}件（第6回から両方を見せる）`);

// 2) 配送：自社の店の荷物が少ない日（昼の便がほとんどない）でも、見込みが黒字で実際が赤字にならない
const binOf=(to,w)=>DC.binFor(CCF,H.handleMin,to,w);
const days=[
  {name:'荷物が多い日',st:[{key:'M-soto',runs:[{bin:'朝の便',f:900,c:400},{bin:'昼前の便',f:200,c:200},{bin:'午後の便',f:150,c:150}]},{key:'P-naka',runs:[{bin:'朝の便',f:600,c:300},{bin:'昼前の便',f:300,c:150},{bin:'午後の便',f:200,c:100}]}]},
  {name:'昼の便が少ない日',st:[{key:'M-soto',runs:[{bin:'朝の便',f:900,c:400},{bin:'昼前の便',f:20,c:10}]},{key:'P-naka',runs:[{bin:'朝の便',f:600,c:300}]}]}];
for(const dy of days){let n=0,flip=0,flipOld=0,newRun=0;
  for(let d=1;d<=300;d++)for(const o of DC.offersOn(cfg,{},31,d)){if(o.kind!=='haul'||o.cargo==='frozen')continue;
    const hi={day:d,cond:{day:'wd',wx:'sun'},slip:null,stores:dy.st},P0=HC.dayPlan(H,CCF,C,hi),P={runs:P0.runs,trucks:CCF.slip.trucks,H};
    const x={k:'haul',c:o.carts,to:o.to,w:o.win,b:binOf(o.to,o.win),n:o.name,f:o.fare,s:0};
    const P1=HC.dayPlan(H,CCF,C,{...hi,stores:[...dy.st,...DC.haulStops({t:x},H.perCart)]}),act=(P1.sum.profit-P0.sum.profit);   /* 実際：配送会社のもうけの差（運賃−増えた費用） */
    const old=DC.haulOutlook(cfg,o,P,false),neu=DC.haulOutlook(cfg,o,Object.assign({},P,{binOf,margin:bin=>DC.haulMargin(HC,H,CCF,C,hi,Object.assign({},x,{b:bin}))}),false);
    n++;if(neu.mode==='new')newRun++;
    assert.equal(neu.run?neu.run.bin:neu.bin,x.b,'見込みの便＝実際に積む便');
    assert.equal(neu.profit,act,`${o.id}：見込みのもうけ＝実際のもうけ（${dy.name}）`);
    if(neu.profit>0&&act<0)flip++;if(old.profit>0&&act<0)flipOld++;
    // binOf・margin なし＝前と同じ（便を探す見込み）
    assert.deepEqual(DC.haulOutlook(cfg,o,P,false),old);}
  assert.equal(flip,0);
  console.log(`  ${dy.name}：配送の相談 ${n}件。前の見込みは黒字→実際は赤字が ${flipOld}件、第6回は 0件（この荷物だけで1便 ${newRun}件）`);}
console.log('deals-outlook.test ok');
