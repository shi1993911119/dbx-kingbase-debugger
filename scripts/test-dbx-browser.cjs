"use strict";
// DBX sidebar context + saved connections are synthetic. Exercise the actual UI
// in a sandbox, without using the user's clipboard, DBX profiles or database.
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const {chromium} = require("playwright");
const root = path.resolve(process.env.DBX_TEST_UI_ROOT || path.join(__dirname,".."));
const read = name => fs.readFileSync(path.join(root,"ui",name),"utf8");
function fakeHost() {
  const connection={id:"dev",name:"金仓开发库",database:"demo_db",dbType:"kingbase",connected:true};
  const target={connectionId:"dev",database:"demo_db",schema:"demo_user",dbType:"kingbase",routine:"calculate_total",routineType:"PROCEDURE"};
  const preflight={database:"demo_db",user:"demo_user",targetPid:142,controlPid:141,extensionVersion:"1.3"};
  let row={id:"private-old",host:"server.example",port:54321,username:"demo_user",database:"demo_db",name:"开发库调试",timeout:30,jdbcJar:"/opt/drivers/kingbase8.jar",passwordSaved:true};
  let session="",status,listener;
  window.calls=[];
  window.writes=[];
  window.longValue='{"items":['+Array(2000).fill('{"name":"示例商品","qty":3}').join(",")+']}';
  window.pause=()=>{
    status={connectionId:session,state:"paused",revision:1,generation:"test-pause",preflight,
      position:{func:42,linenumber:2,targetname:"demo_user.calculate_total"}};
    listener({method:"debug/state",params:status});
  };
  window.dbxPlugin={
    ready:Promise.resolve(target),capabilities:{connectionsApi:true,clipboardWrite:true},
    clipboard:{async writeText(text){if(window.rejectCopy)throw Error("unavailable");window.writes.push(text);return {success:true};}},
    onEvent(f){listener=f;},onContext(f){window.reopen=f;},notify(){},
    getConnections:async()=>[connection,{...connection,id:"other",name:"金仓测试库",connected:false}],
    invoke:async(method,p)=>{
      calls.push(method);
      if(method==="profiles/pickJdbc")return {path:window.pickedPath ?? null};
      if(method==="profiles/list")return {items:[{...row,connected:!!session,sessionId:session}],passwordStorageAvailable:true,passwordStorageLabel:"macOS 钥匙串"};
      if(method==="profiles/save"){window.savedDriver=p.profile.jdbcJar;row={...p.profile,id:"private-new"};return row;}
      if(method==="profiles/connect"){
        session=row.id+":"+p.tabId;
        return {profile:row,status:{connectionId:session,state:"idle",revision:0,preflight}};
      }
      if(method==="debug/preflight")return preflight;
      if(method==="debug/status")return status;
      if(method==="debug/inspect")return{stack:[{callcount:0,targetname:"demo_user.calculate_total",linenumber:2}],breakpoints:[],variables:[
        {name:"p_qty",dtype:23,value:"3"},{name:"p_price",dtype:1700,value:"128.50"},
        {name:"v_payload",dtype:25,value:window.longValue},
        {varname:"v_message",typeoid:1043,varvalue:"第一行：订单已确认\r\n第二行：等待发货  "},
        {name:"p_total",dtype:1700,value:null}
      ]};
      if(method==="debug/listRoutines")return {items:[{oid:42,schema_name:p.schema,routine_name:p.search,kind:p.exactKind,arguments:"p_qty integer, p_price numeric, OUT p_total numeric"}]};
      if(method==="debug/source")return {source:"BEGIN\n  p_total := p_qty * p_price;\nEND;"};
      if(method==="debug/parameters")return {supported:true,parameters:[{name:"p_qty",type:"integer",mode:"IN",position:1},{name:"p_price",type:"numeric",mode:"IN",position:2},{name:"p_total",type:"numeric",mode:"OUT",position:3}]};
      throw Error("Unexpected RPC "+method);
    }
  };
}
const script = code => "<script>" + code.replace(/<\/script/gi,"<\\/script") + "</script>";
async function main(){
  const browser=await chromium.launch({headless:true,executablePath:process.env.DBX_TEST_CHROMIUM || undefined});
  try {
    const page=await browser.newPage({viewport:{width:1600,height:1200},deviceScaleFactor:1});
    page.setDefaultTimeout(4500);
    const errors=[];page.on("pageerror",error=>errors.push(error.message));
    const content=read("index.html").replace('<link rel="stylesheet" href="style.css">',()=>"<style>"+read("style.css")+"</style>")
      .replace(/<script src="([^"]+)"><\/script>/g,(_,name)=>script(read(name)))
      .replace("</head>",()=>script("("+fakeHost.toString()+")()")+"</head>");
    await page.setContent('<style>html,body{margin:0;height:100%}iframe{display:block;border:0;width:1240px;height:800px}</style><iframe sandbox="allow-scripts allow-forms"></iframe>');
    await page.locator("iframe").evaluate((iframe,html)=>{iframe.srcdoc=html;},content);
    const frame=page.frameLocator("iframe"), byId=id=>frame.locator("#"+id);
    const screenshot=async(name,locator)=>{
      if(!process.env.DBX_PREVIEW_DIR)return;
      fs.mkdirSync(process.env.DBX_PREVIEW_DIR,{recursive:true});
      await locator.screenshot({path:path.join(process.env.DBX_PREVIEW_DIR,name+".png")});
    };
    await byId("profileUrl").waitFor();
    assert.equal(await byId("dbxSelect").inputValue(),"dev");
    assert.equal(await byId("profileJdbcJar").inputValue(),"/opt/drivers/kingbase8.jar");
    await byId("profileSelect").selectOption("private-old");
    assert.equal(await byId("dbxSelect").inputValue(),"dev");
    assert.equal(await byId("profileUrl").isVisible(),false);
    assert.equal(await byId("profileJdbcJar").isVisible(),false);
    assert.equal(await byId("profilePickJar").isVisible(),false);
    assert.equal(await byId("profilePassword").inputValue(),"");
    assert.equal(await byId("profileRememberPassword").isChecked(),true);
    await byId("profileSelect").blur();
    await screenshot("link",byId("connectionDialog"));
    await frame.locator("#advancedProfile summary").click();
    assert.equal(await byId("profileJdbcJar").isVisible(),true);
    await byId("profilePickJar").click();
    assert.equal(await byId("profileJdbcJar").inputValue(),"/opt/drivers/kingbase8.jar","cancelling preserves an existing path");
    const driver="/opt/金仓 驱动/kingbase8.jar";
    await frame.locator("body").evaluate((_,path)=>window.pickedPath=path,driver);
    await byId("profilePickJar").click();
    assert.equal(await byId("profileJdbcJar").inputValue(),driver);
    await byId("profileNew").click();
    assert.equal(await byId("dbxSelect").inputValue(),"dev");
    assert.equal(await byId("profileSelect").inputValue(),"");
    assert.equal(await byId("profileJdbcJar").isVisible(),true);
    await byId("profileJdbcJar").fill("/tmp/manual.jar");
    await byId("profilePickJar").click();
    assert.equal(await byId("profileJdbcJar").inputValue(),driver);
    assert(await frame.locator("body").evaluate(()=>!window.calls.some(name=>["profiles/test","profiles/save","profiles/connect"].includes(name))));
    await byId("profilePickJar").blur();
    await screenshot("jdbc-picker",byId("connectionDialog"));
    const paste=raw=>byId("profileUrl").evaluate((node,raw)=>{
      const data=new DataTransfer();data.setData("text/plain",raw);
      node.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));
    },raw);
    await paste("kingbase8://demo_user@server.example:54321/demo_db?sslmode=require");
    await byId("profileConnect").click();
    assert.match(await byId("profileMessage").textContent(),/SSL/);
    await paste("kingbase8://demo_user@server.example:54321/demo_db");
    assert.equal(await byId("profileHost").inputValue(),"server.example");
    assert.equal(await byId("profileUsername").inputValue(),"demo_user");
    await byId("profileRememberPassword").check();
    await byId("profilePassword").fill("synthetic");
    await byId("profilePassword").blur();
    await screenshot("connection",byId("connectionDialog"));
    await byId("profileConnect").click();
    await byId("connectionDialog").waitFor({state:"hidden"});
    assert.equal(await frame.locator("body").evaluate(()=>window.savedDriver),driver);
    assert.equal(await byId("sourceTitle").textContent(),"demo_user.calculate_total");
    await screenshot("routine",page.locator("iframe"));
    await frame.locator("body").evaluate(()=>window.reopen({connectionId:"dev",database:"demo_db",schema:"demo_user",dbType:"kingbase",routine:"tax_amount",routineType:"FUNCTION"}));
    assert.equal(await byId("sourceTitle").textContent(),"demo_user.tax_amount");
    const calls=await frame.locator("body").evaluate(()=>window.calls);
    assert.equal(calls.filter(m=>m==="profiles/connect").length,1);
    assert(!calls.includes("debug/start"));
    await frame.locator("body").evaluate(()=>window.pause());
    const fields=frame.locator("#variables textarea"), buttons=frame.locator("#variables .variable-copy");
    const long=fields.nth(2);
    await long.waitFor();
    assert.equal(await fields.count(),5);
    assert.equal(await buttons.count(),5);
    assert.equal(await long.isEditable(),false);
    assert(await byId("variables").evaluate(el=>el.scrollWidth<=el.clientWidth+1),"a long value must scroll within its field");
    for(const combo of ["Control+a","Meta+a"]){
      await long.click();
      await long.press(combo);
      assert(await long.evaluate(el=>el.selectionStart===0 && el.selectionEnd===window.longValue.length && el.selectionEnd===el.value.length));
    }
    await long.press("x");
    assert(await long.evaluate(el=>el.value===window.longValue));
    await long.evaluate(el=>{el.setSelectionRange(1,4);el.scrollLeft=0;});
    await buttons.nth(2).click();
    assert(await long.evaluate(()=>window.writes.length===1 && window.writes[0]===window.longValue));
    assert.equal(await byId("variableCopyStatus").textContent(),"已复制");
    if(process.env.DBX_PREVIEW_DIR){
      await page.locator("iframe").evaluate(el=>el.style.height="1020px");
      await byId("sourceSplitter").press("Shift+ArrowLeft");
      await byId("sourceSplitter").press("ArrowLeft");
      await byId("inspectSplitter").press("Shift+ArrowDown");
      await buttons.nth(2).click();
      await screenshot("variables",frame.locator(".pane.vars"));
    }
    await buttons.nth(3).click();
    assert.equal(await long.evaluate(()=>window.writes.at(-1)),"第一行：订单已确认\r\n第二行：等待发货  ");
    await long.evaluate(()=>window.rejectCopy=true);
    await buttons.nth(2).click();
    assert.match(await byId("variableCopyStatus").textContent(),/已全选/);
    assert(await long.evaluate(el=>document.activeElement===el && el.selectionStart===0 && el.selectionEnd===el.value.length));
    await byId("sourceSplitter").press("End");
    assert(await buttons.first().evaluate(el=>el.getBoundingClientRect().right<=document.getElementById("variables").getBoundingClientRect().right+1));
    assert.deepEqual(errors,[]);
    console.log("PASS: Chromium DBX sandbox, URL paste, SSL rejection, contextual navigation, no auto-execution, read-only Ctrl+A and Meta+A, long and multiline copy, failure selection, narrow pane");
  } finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exit(1);});
