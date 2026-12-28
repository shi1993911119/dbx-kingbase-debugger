"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {JSDOM} = require("jsdom");
const root = path.resolve(process.env.DBX_TEST_UI_ROOT || path.join(__dirname,".."));
const read = name => fs.readFileSync(path.join(root,name),"utf8");
const kb = {id:"dbx-a",name:"开发环境",database:"demo_db",schema:"demo_user",dbType:"kingbase",connected:true};
const hosts = [kb,{...kb,id:"dbx-b",connected:false},{...kb,id:"read",readOnly:true},{...kb,id:"unrelated",dbType:"postgres"}];
const routine = {connectionId:kb.id,dbType:kb.dbType,database:kb.database,schema:"accounting",routine:"probe",routineType:"PROCEDURE"};
const profile = {id:"private-001",dbxConnectionId:kb.id,name:"已关联",host:"localhost",port:54321,
  database:"demo_db",username:"demo_user",jdbcJar:"/trusted/driver.jar",timeout:30,passwordSaved:true};
const delay = () => new Promise(resolve => setTimeout(resolve,5));
async function until(condition) {
  for(let i=0;i<250;i++) { if(condition())return; await delay(); }
  throw Error("DBX workbench did not settle");
}
async function launch(context, initial=[], options={}) {
  const dom=new JSDOM(read("ui/index.html"),{runScripts:"outside-only"});
  const w=dom.window,$=id=>w.document.getElementById(id),calls=[],events={};
  let rows=initial.map(row=>({...row})),connected="",session="";
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event("close"));};
  const preflight={database:kb.database,user:kb.schema,targetPid:12,controlPid:11};
  w.dbxPlugin={
    ready:Promise.resolve(context),capabilities:{connectionsApi:true},
    getConnections:async()=>{if(options.failList)throw Error("unavailable");return hosts;},
    onContext:f=>events.context=f,onEvent:f=>events.event=f,workbench:{onClose:f=>events.close=f},
    invoke:async(method,p)=>{
      calls.push({method,p:JSON.parse(JSON.stringify(p))});
      if(method.startsWith("profiles/"))assert.match(p.tabId,/^tab-/);
      if(method==="profiles/list")return {items:rows.map(row=>({...row,connected:connected===row.id,sessionId:session})),passwordStorageAvailable:true};
      if(method==="profiles/save"){
        const saved={...p.profile,id:p.profile.id||"private-002"};
        rows=rows.filter(row=>row.id!==saved.id).concat(saved);return saved;
      }
      if(method==="profiles/connect"){
        if(options.failConnect)throw Error("合成连接失败");
        connected=p.id;session=p.id+":"+p.tabId;
        return {profile:rows.find(row=>row.id===connected),status:{connectionId:session,state:"idle",revision:0,preflight}};
      }
      if(method==="profiles/disconnect")return {success:true};
      assert.equal(p.connectionId,session,"must use tab-specific backend session");
      if(method==="debug/preflight")return preflight;
      if(method==="debug/listRoutines"){
        const item={oid:101,schema_name:p.schema,routine_name:"probe",kind:"p",arguments:"id integer"};
        return {items:[item,{...item,oid:102,routine_name:"probe_more"},{...item,oid:103,kind:"f"},
          {...item,oid:104,schema_name:"other"},...(options.overload?[{...item,oid:105,arguments:"id text"}]:[])]};
      }
      if(method==="debug/source")return {source:"BEGIN\nNULL;\nEND;"};
      if(method==="debug/parameters")return {supported:true,parameters:[]};
      if(method==="debug/inspect")return {};
      throw Error("Unexpected API: "+method);
    }
  };
  for(const name of ["forms","dbx","launcher","call-import","app"])w.eval(read("ui/"+name+".js"));
  const select=(id,value)=>{$(id).value=value;$(id).dispatchEvent(new w.Event("change"));};
  const paste=value=>{
    const event=new w.Event("paste",{cancelable:true});
    Object.defineProperty(event,"clipboardData",{value:{getData:()=>value}});
    $("profileUrl").dispatchEvent(event);assert.equal(event.defaultPrevented,true);assert.equal($("profileUrl").value,"");
  };
  const records=name=>calls.filter(row=>row.method===name).map(row=>row.p);
  await until(()=>($("connectionDialog").open&&!$("profileConnect").disabled)||
    ($("connectionDialog").open&&!$("profileNew").disabled)||!$("start").disabled||$("routine").options.length>1);
  return {w,$,calls,events,select,paste,records,close(){w.close();}};
}
async function main(){
  const h=await launch({launcher:true},[{...profile,dbxConnectionId:undefined}]);
  const parse=h.w.KingbaseDBX.parseUrl;
  h.$("advancedProfile").open=true;
  const ipv6=parse("kingbase8://%E6%B5%8B%E8%AF%95%40dev@[2001:db8::2]:54322/%E6%B5%8B%E8%AF%95%20%E5%BA%93");
  assert.deepEqual({...ipv6},{host:"2001:db8::2",port:54322,username:"测试@dev",database:"测试 库"});
  assert.deepEqual({...parse("jdbc:kingbase8://demo.example/demo_db")},{host:"demo.example",port:54321,database:"demo_db",username:""});
  for(const bad of ["kingbase8://u:SECRET@host/test","kingbase8://host/test?password=SECRET","kingbase8://host/test?sslmode=require","kingbase8://host:0/db","kingbase8://host:99999/db","kingbase8://a,b/db","postgres://localhost/db","kingbase8://host/test%0a","kingbase8://host/%zz","kingbase8://[not-an-ip]/db"]){
    assert.throws(()=>parse(bad));h.paste(bad);assert.equal(h.$("profileHost").value,"localhost");
    assert(!h.$("profileMessage").textContent.includes("SECRET"));h.$("profileConnect").click();
  }
  assert.equal(h.records("profiles/connect").length,0);
  assert.equal(h.$("dbxSelect").options.length,4);
  assert(h.$("dbxSelect").querySelector('[value="read"]').disabled);
  assert.match(h.$("dbxSelect").options[1].textContent,/dbx-a/);
  h.$("profileNew").click();
  h.select("dbxSelect","dbx-b");
  assert.equal(h.$("profileJdbcJar").value,profile.jdbcJar);
  assert.equal(h.$("profileName").value,kb.name);
  assert.equal(h.$("profileDatabase").value,kb.database);
  assert.equal(h.$("profileRememberPassword").checked,false);
  h.$("profilePassword").value="OLD";
  h.paste("kingbase8://test%40user@host.example:54322/demo_db");
  assert.equal(h.$("profilePassword").value,"");
  assert.equal(h.$("profileUsername").value,"test@user");
  assert.equal(h.$("profilePort").value,"54322");
  h.$("profilePassword").value="LOCAL";
  h.$("profileConnect").click();
  await until(()=>!h.$("connectionDialog").open);
  const saved=h.records("profiles/save")[0].profile;
  assert.equal(saved.dbxConnectionId,"dbx-b");assert.equal(saved.host,"host.example");
  assert(!JSON.stringify(saved).includes("LOCAL"));assert(!JSON.stringify(h.calls).includes("kingbase8://"));
  assert.equal(h.records("debug/listRoutines")[0].schema,kb.schema);
  h.close();

  const auto=await launch(routine,[{...profile,id:"private-b",dbxConnectionId:"dbx-b"},profile]);
  await until(()=>!auto.$("start").disabled);
  assert.equal(auto.records("profiles/save").length,0);
  const reuse=auto.records("profiles/connect")[0];
  assert.equal(reuse.id,profile.id);assert.equal(reuse.useSavedPassword,true);assert(!("password" in reuse));
  assert.equal(auto.$("schema").value,"accounting");assert.equal(auto.$("routine").value,"101");
  assert.equal(auto.records("debug/listRoutines")[0].exactKind,"p");
  await auto.events.context({...routine,routineType:"FUNCTION"});
  assert.equal(auto.$("routine").value,"103");
  assert.equal(auto.records("profiles/connect").length,1);
  await auto.events.context({...routine,routine:"missing"});
  assert.equal(auto.$("start").disabled,true);assert.match(auto.$("message").textContent,/未找到/);
  await auto.events.context(routine);
  auto.$("start").click();assert(auto.$("parameterDialog").open);
  assert.match(auto.$("parameterRoutine").textContent,/demo_user@localhost:54321\/demo_db/);
  await auto.events.context({...routine,routineType:"FUNCTION"});
  assert.equal(auto.$("routine").value,"101");assert.equal(auto.records("debug/start").length,0);
  auto.$("parameterCancel").click();
  auto.events.event({method:"debug/state",params:{connectionId:reuse.id+":"+reuse.tabId,state:"paused",generation:"g",revision:1,preflight:{}}});
  await auto.events.context({...routine,routineType:"FUNCTION"});
  assert.equal(auto.$("routine").value,"101");
  await auto.events.close();assert.equal(auto.records("profiles/disconnect")[0].tabId,reuse.tabId);
  auto.close();

  const multi=await launch(routine,[profile],{overload:true});
  await until(()=>multi.$("routine").options.length===3);
  assert.equal(multi.$("routine").value,"");assert.match(multi.$("message").textContent,/重载/);
  assert.equal(multi.records("debug/source").length,0);multi.close();
  const first=await launch(routine,[{...profile,dbxConnectionId:undefined}]);
  assert.equal(first.$("dbxSelect").value,kb.id);assert.equal(first.$("profileSelect").value,"");
  first.$("profileHost").value="draft";
  await first.events.context(routine);
  assert.equal(first.$("profileHost").value,"draft");
  first.paste("kingbase8://tester@localhost/other");assert.match(first.$("profileMessage").textContent,/不一致/);
  first.select("profileSelect",profile.id);
  assert.equal(first.$("dbxSelect").value,kb.id);
  first.$("profileConnect").click();await until(()=>!first.$("connectionDialog").open);
  assert.equal(first.records("profiles/save")[0].profile.dbxConnectionId,kb.id);
  assert.equal(first.records("profiles/connect")[0].useSavedPassword,true);
  assert.equal(first.$("routine").value,"101");first.close();
  const toolbar=await launch({launcher:true},[{...profile,dbxConnectionId:undefined}]);
  toolbar.select("dbxSelect",kb.id);
  assert.equal(toolbar.$("profileSelect").value,profile.id);
  assert.equal(toolbar.$("profileRememberPassword").checked,true);
  assert.match(toolbar.$("profileMessage").textContent,/核对直连地址/);
  assert.equal(toolbar.records("profiles/connect").length,0);
  toolbar.close();
  for(const [context,options] of [[{...routine,database:"other"},{}],[{...routine,connectionId:"read"},{}],[{...routine,restored:true},{}],[routine,{failList:true}],[routine,{failConnect:true}]]){
    const fallback=await launch(context,[profile],options);
    assert.equal(fallback.$("connectionDialog").open,true);assert.equal(fallback.records("debug/listRoutines").length,0);
    assert.equal(fallback.records("profiles/connect").length,options.failConnect?1:0);
    if(options.failConnect)assert.match(fallback.$("profileMessage").textContent,/合成连接失败/);
    fallback.close();
  }
  console.log("PASS: DBX URL, driver reuse, saved profile binding, isolated tab sessions, exact routine and overloads, read-only and failure fallback, no implicit execution");
}
main().catch(error=>{console.error(error);process.exit(1);});
