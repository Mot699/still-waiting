import test from "node:test"; import assert from "node:assert/strict";
import { analyse, baseSubject, parseAddress, findQuestion, toCsv, codeMatches, isRobot, accountsWithoutSent } from "../src/core.js";
const now = Date.UTC(2026,11,26,12), D=86400000; let n=0;
const m=(author,to,subject,ago,x={})=>({id:++n,headerMessageId:"m"+n,author,recipients:[].concat(to),ccList:[],subject,date:new Date(now-ago*D),...x});
const ME="Me <me@studio.example>", A="Ann Lee <ann@acme.example>", B="bob@gmail.com", C="cat@gmail.com";
const run=(l,o)=>analyse(l,["ME@studio.example"],{now,...o});
const subj=r=>r.map(x=>x.subject);
test("subject prefixes",()=>{ for (const s of ["Re: AW: Offer","WG: offer","Re[2]: Offer ","[list] Re: Offer","回复：Offer","RE: Re: re:offer"]) assert.equal(baseSubject(s),"offer",s); assert.equal(baseSubject("Reference list"),"reference list"); });
test("addresses",()=>{ assert.deepEqual(parseAddress('"Lee, Ann" <Ann@Acme.example>'),{name:"Lee, Ann",email:"ann@acme.example"}); assert.deepEqual(parseAddress("x@y.z"),{name:"",email:"x@y.z"}); assert.equal(parseAddress("undisclosed-recipients:;").email,""); });
test("no answer is listed, answer removes it",()=>{ assert.deepEqual(subj(run([m(ME,A,"Offer",5)]).waiting),["Offer"]); assert.equal(run([m(ME,A,"Offer",5),m(A,ME,"AW: Offer",4)]).waiting.length,0); });
test("colleague at same company counts, stranger on freemail does not",()=>{ assert.equal(run([m(ME,A,"Offer",5),m("Tom <tom@acme.example>",ME,"Re: Offer",4)]).waiting.length,0); assert.equal(run([m(ME,B,"Hi",5),m(C,ME,"Re: Hi",4)]).waiting.length,1); });
test("answer before my last mail does not count",()=>{ const r=run([m(ME,A,"Offer",9),m(A,ME,"Re: Offer",8),m(ME,A,"Re: Offer",7)]).waiting; assert.equal(r.length,1); assert.equal(r[0].days,7); assert.equal(r[0].sentCount,2); });
test("too recent, robots, big lists, self",()=>{ assert.equal(run([m(ME,A,"New",1),m(ME,"no-reply@shop.example","Order",9),m(ME,Array.from({length:12},(_, i)=>`p${i}@x.example`),"News",9),m(ME,ME,"Note",9)]).waiting.length,0); });
test("out of office is not an answer",()=>{ const r=run([m(ME,A,"Offer",5),m(A,ME,"Automatic reply: Offer",5-0.01)]).waiting; assert.equal(r.length,1); assert.ok(r[0].away); });
test("other mail since is shown",()=>{ const r=run([m(ME,A,"Offer",5),m(A,ME,"Lunch",2)]).waiting; assert.equal(r[0].heard.subject,"Lunch"); });
test("empty subject uses any later mail",()=>{ assert.equal(run([m(ME,B,"",5),m(B,ME,"yo",4)]).waiting.length,0); assert.equal(run([m(ME,B,"",5)]).waiting.length,1); });
test("duplicates from All Mail are merged",()=>{ const a=m(ME,A,"Offer",5); assert.equal(run([a,{...a,id:999}]).waiting[0].sentCount,1); });
test("owed: only direct mail from people I know",()=>{ const l=[m(ME,A,"Old",40),m(A,ME,"Can you check?",6),m("shop@shop.example",ME,"Sale",6),m(A,"team@studio.example","FYI",6)]; assert.deepEqual(subj(run(l).owed),["Can you check?"]); l.push(m(ME,A,"Re: Can you check?",2)); assert.equal(run(l).owed.length,0); });
test("question",()=>{ assert.equal(findQuestion("Hi Ann,\n\nCould you confirm the price? Thanks.\n-- \nMe?"),"Hi Ann, Could you confirm the price?"); assert.equal(findQuestion("Thanks!\n> really?\n"),""); assert.equal(findQuestion("Hello\nOn Mon, Ann wrote:\nwhat?"),""); assert.equal(findQuestion("see https://a.b/?x=1 ok"),""); });
test("csv guards formulas",()=>{ assert.ok(toCsv([["=1+1",'a"b']]).includes(`"'=1+1","a""b"`)); });
test("robots",()=>{ assert.ok(isRobot("noreply@x.y")&&isRobot("no-reply+1@x.y")&&!isRobot("newsome@x.y")&&!isRobot("norah@x.y")); });
test("code",async()=>{ const h="ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"; assert.equal(await codeMatches("",h),false); assert.equal(await codeMatches("zzz",h),false); });
test("20,000 messages under 2 s",()=>{ const l=[]; for(let i=0;i<20000;i++) l.push(i%3?m(`p${i%400}@c${i%400}.example`,ME,"S"+i%5000,i%360):m(ME,`p${i%400}@c${i%400}.example`,"S"+i%5000,i%360)); const t=Date.now(); run(l); assert.ok(Date.now()-t<2000,`${Date.now()-t}`); });

test("code pasted in other shapes", async () => {
  const code = "SWABCDEFGHJKLMNPQ", h = (await import("node:crypto")).createHash("sha256").update(code).digest("hex");
  for (const good of ["SW-ABCDE-FGHJK-LMNPQ", " sw abcde fghjk lmnpq ", "ABCDE-FGHJK-LMNPQ", "ＳＷ－ABCDE－FGHJK－LMNPQ", "Still Waiting Pro\n\nYour code: SW-ABCDE-FGHJK-LMNPQ\n\n1. Open the page."]) assert.equal(await codeMatches(good, h), true, good);
  for (const bad of ["SW-ABCDE-FGHJK-LMNP", "SW-ABCDE-FGHJK-LMNPR", "SW", "Still Waiting Pro"]) assert.equal(await codeMatches(bad, h), false, bad);
});
test("accounts without sent mail", () => {
  const acc = [{ id: "a", name: "A", emails: ["Me@x.example"] }, { id: "b", name: "B", emails: ["me@y.example"] }, { id: "c", name: "C", emails: ["me@z.example"] }];
  const mails = [{ accountId: "a", author: "Me <me@x.example>" }, { accountId: "a", author: "o@o.example" }, { accountId: "b", author: "o@o.example" }];
  assert.deepEqual(accountsWithoutSent(mails, acc).map(a => a.id), ["b"]);
});
