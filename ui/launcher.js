"use strict";
window.KingbaseConnections = Object.freeze({
  async create(host, callbacks) {
    const $ = id => document.getElementById(id);
    const fields = {name:"profileName",host:"profileHost",port:"profilePort",database:"profileDatabase",username:"profileUsername",jdbcJar:"profileJdbcJar",timeout:"profileTimeout"};
    let profiles = [], currentId = "", editId = "", token = "", pendingId = "", pending = null, closing = false, loading = false, vaultAvailable = false, passwordChoiceTouched = false;
    let vaultLabel = "系统凭据存储";
    const tabId = "tab-" + Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16)).join("-");
    const invoke = (method, params = {}) => host.invoke(method, {...params,tabId}, {timeoutMs:150000});
    const dbx = window.KingbaseDBX;
    const urlPlaceholder = $("profileUrl").placeholder;
    let hosts = [], binding = "", target = null, listFailed = false, pickingJar = false;
    const linked = () => hosts.find(row => row.id === binding);
    const activeTarget = () => target?.id === binding ? target : null;
    const requestedDatabase = () => activeTarget()?.database || linked()?.database || "";
    const defaults = () => ({name:linked()?.name || activeTarget()?.name || "金仓调试",host:"",port:54321,
      database:requestedDatabase(),username:"",jdbcJar:profiles.at(-1)?.jdbcJar || "",timeout:30});
    function matchingProfile() {
      const database = requestedDatabase();
      const matches = profiles.filter(row => row.dbxConnectionId === binding && (!database || row.database === database));
      return matches.length === 1 ? matches[0] : null;
    }
    function renderHost() {
      const row = linked(), requested = activeTarget();
      $("dbxPicker").hidden = !host.capabilities?.connectionsApi && !binding;
      $("dbxRefresh").hidden = !host.capabilities?.connectionsApi;
      $("dbxSelect").replaceChildren(new Option("不关联 DBX 连接", ""));
      for (const item of hosts) {
        const duplicate = hosts.some(other => other.id !== item.id && other.name === item.name && other.database === item.database);
        const label = [item.name,item.database,duplicate ? item.id : "",item.connected ? "已连接" : "未连接",item.readOnly ? "只读" : ""].filter(Boolean).join(" · ");
        $("dbxSelect").append(new Option(label, item.id));
        $("dbxSelect").lastChild.disabled = item.readOnly;
      }
      if (binding && !row) $("dbxSelect").append(new Option((requested?.name || binding) + " · 暂不可用", binding));
      $("dbxSelect").value = binding;
      const hint = $("dbxHint");
      hint.textContent = listFailed ? "暂时无法读取 DBX 列表，可刷新或使用独立配置。" :
        binding && !row ? "未找到对应的 DBX 金仓连接。可刷新或解除关联。" :
        row?.readOnly ? "此 DBX 连接为只读，不能用于调试。" :
        requested?.routine ? "调试目标  " + [requested.database,requested.schema,requested.routine].filter(Boolean).join(".") :
        !hosts.length && host.capabilities?.connectionsApi ? "暂无 DBX 金仓连接，可直接填写调试配置。" :
        binding ? "保存后按 DBX 连接和库名关联。调试器直连数据库，不复用 DBX 隧道或代理。" : "";
      hint.hidden = !hint.textContent;
    }
    async function refreshHosts() {
      try { hosts = await dbx.list(host); listFailed = false; }
      catch { hosts = []; listFailed = true; }
      if (!closing) renderHost();
    }
    function applyUrl(raw) {
      $("profileUrl").value = "";
      $("profileUrl").placeholder = urlPlaceholder;
      try {
        const parsed = dbx.parseUrl(raw);
        const database = activeTarget()?.database;
        if (database && parsed.database && database !== parsed.database)
          throw new Error("链接中的库名与右键选择的数据库不一致，请从目标库复制链接。");
        $("profileUrl").setCustomValidity("");
        $("profileUrl").placeholder = "已导入，可粘贴新链接替换";
        $("profilePassword").value = "";
        for (const key of ["host","port","username"]) $(fields[key]).value = parsed[key];
        $("profileDatabase").value = parsed.database || requestedDatabase();
        if (!binding && !editId) $("profileName").value = parsed.database || parsed.host;
        const incomplete = !parsed.username || !$("profileDatabase").value;
        $("advancedProfile").open = incomplete || !!editId;
        message(incomplete ? "已导入地址，请补全用户名和数据库。" : "请核对上方地址。调试器使用 JDBC 直连，不经过 DBX 隧道或代理。");
        render();
      } catch (error) {
        $("profileUrl").setCustomValidity(error.message);
        message(error.message,true);
      }
    }
    const selected = () => profiles.find(p => p.id === editId);
    function message(text, error = false) { $("profileMessage").textContent = text; $("profileMessage").classList.toggle("error", error); }
    function render() {
      const locked = !!pending || loading || callbacks.isLocked(), connected = !!selected()?.connected;
      const unavailable = !!binding && (!linked() || linked().readOnly);
      $("dbxSelect").disabled = locked;
      $("dbxRefresh").disabled = locked;
      $("profileUrl").disabled = locked || connected;
      $("urlImport").hidden = connected;
      $("profileEndpoint").textContent = dbx.endpoint({host:$("profileHost").value, username:$("profileUsername").value,
        port:$("profilePort").value, database:$("profileDatabase").value});
      for (const id of Object.values(fields)) $(id).disabled = locked || connected;
      $("profilePickJar").disabled = locked || connected;
      $("profilePickJar").textContent = pickingJar ? "选择中…" : "选择文件…";
      $("profilePassword").disabled = locked || connected;
      $("profileRememberPassword").disabled = locked || connected || !vaultAvailable;
      const saved = savedPasswordMatches();
      $("profilePassword").placeholder = saved ? "已保存，留空使用；输入可更换" : "请输入数据库密码";
      $("profilePasswordStatus").textContent = !vaultAvailable ? `${vaultLabel}组件不可用，密码仅本次使用` : selected()?.passwordStatusUnknown ? `暂时无法确认${vaultLabel}状态，可手动输入密码` : saved ? "已保存密码；取消勾选并保存可删除" : "尚未保存密码";
      for (const id of ["profileSelect","profileNew","connectionClose"]) $(id).disabled = locked;
      $("profileDelete").disabled = locked || !editId || connected;
      $("profileSave").disabled = locked || connected || unavailable;
      $("profileTest").disabled = locked || connected || unavailable;
      $("profileConnect").disabled = locked || (!connected && unavailable);
      $("profileDisconnect").disabled = locked || !currentId;
      $("profileConnect").textContent = connected ? "返回调试" : "保存并连接";
      $("profileDeleteConfirmButton").disabled = locked;
      $("profileDeleteCancel").disabled = locked;
    }
    function fill(profile, hostId = profile?.dbxConnectionId || "") {
      binding = hostId;
      renderHost();
      $("profileUrl").value = "";
      $("profileUrl").placeholder = profile ? "已使用保存的地址，可粘贴新链接替换" : urlPlaceholder;
      $("profileUrl").setCustomValidity("");
      $("advancedProfile").open = !host.capabilities?.connectionsApi && !hostId;
      editId = profile?.id || "";
      // Existing profiles only need their endpoint and password status visible.
      // Reuse the same fields and validation for editing and first-time setup.
      $("detailsLabel").textContent = editId ? "连接详情与驱动" : "连接详情与手动填写";
      if (editId) {
        $("connectionDetails").before($("urlImport"));
        $("connectionDetails").append($("driverField"));
      } else {
        $("advancedProfile").before($("urlImport"));
        $("credentials").prepend($("driverField"));
      }
      const values = profile || defaults();
      for (const [key,id] of Object.entries(fields)) $(id).value = values[key] ?? "";
      $("profilePassword").value = "";
      $("profileRememberPassword").checked = !!profile?.passwordSaved;
      passwordChoiceTouched = false;
      $("profileSelect").value = editId;
      $("profileDeleteConfirm").hidden = true;
      message(profile?.connected ? "此连接正在使用。可直接返回调试，编辑配置前请先断开连接。" :
        profile && binding && !profile.dbxConnectionId ? "请核对地址和库名。保存后将此配置关联到所选 DBX 连接。" :
        !profile && binding && profiles.some(p => !p.dbxConnectionId && p.database === requestedDatabase()) ?
          "已有同库名的配置，可从「调试配置」中选择，跳过 URL 导入。" : "");
      render();
    }
    function read() {
      if (!$("connectionForm").reportValidity()) throw new Error("请填写完整的连接信息。");
      const profile = {};
      if (editId) profile.id = editId;
      if (binding) profile.dbxConnectionId = binding;
      for (const [key,id] of Object.entries(fields)) profile[key] = ["port","timeout"].includes(key) ? Number($(id).value) : $(id).value.trim();
      if (activeTarget()?.database && profile.database !== activeTarget().database)
        throw new Error("调试配置与右键选择的数据库不一致，请核对库名。");
      return profile;
    }
    function savedPasswordMatches() {
      const p = selected();
      return !!p?.passwordSaved && ["host","port","database","username"].every(key => String(p[key]) === $(fields[key]).value.trim());
    }
    function passwordRequest(includeRemember = false) {
      const password = $("profilePassword").value, remember = $("profileRememberPassword").checked;
      const result = {useSavedPassword: password === "" && remember && savedPasswordMatches()};
      if (!result.useSavedPassword) result.password = password;
      if (includeRemember && vaultAvailable && (remember || selected()?.passwordSaved || passwordChoiceTouched)) result.rememberPassword = remember;
      return result;
    }
    async function refresh(preferred = editId, keepFields = false) {
      const result = await invoke("profiles/list");
      if (closing) return;
      if (!Array.isArray(result.items)) throw new Error("插件连接列表格式无效。");
      profiles = result.items;
      vaultAvailable = result.passwordStorageAvailable === true;
      vaultLabel = ["Windows 凭据管理器","macOS 钥匙串"].includes(result.passwordStorageLabel) ? result.passwordStorageLabel : "系统凭据存储";
      $("profilePasswordLabel").textContent = `记住密码（${vaultLabel}）`;
      $("connectionHelp").textContent = `密码仅用于调试连接。勾选后保存到${vaultLabel}，下次可留空。`;
      $("driverPaths").replaceChildren(...[...new Set(profiles.map(row => row.jdbcJar))].map(path => new Option(path,path)));
      currentId = profiles.find(p => p.connected)?.id || "";
      $("profileSelect").replaceChildren(new Option("新建连接", ""));
      for (const p of profiles) $("profileSelect").append(new Option(`${p.name} · ${p.database}${p.connected ? " · 已连接" : ""}`, p.id));
      const choice = profiles.find(p => p.id === preferred) || profiles.find(p => p.connected) || profiles[0];
      if (keepFields) { editId = preferred; $("profileSelect").value = preferred; render(); }
      else fill(choice);
    }
    function run(fn, validate = false) {
      if (pending || loading || closing || callbacks.isLocked()) return Promise.resolve();
      // Validate before render disables fields; disabled inputs are excluded
      // from constraint validation by the browser.
      if (validate && $("profileUrl").value) applyUrl($("profileUrl").value);
      if (validate && $("profileUrl").validationMessage) {
        message($("profileUrl").validationMessage, true); return Promise.resolve();
      }
      if (validate && $("advancedProfile").querySelector(":invalid")) $("advancedProfile").open = true;
      if (validate && !$("connectionForm").reportValidity()) {
        message("请填写完整且有效的连接信息。", true); return Promise.resolve();
      }
      // Assign before the first async operation so repeated clicks cannot start another request.
      pending = Promise.resolve().then(fn).catch(error => { if (!closing) message(error.message || String(error), true); }).finally(() => {
        pending = null; pendingId = ""; callbacks.onBusy(false); if (!closing) render();
      });
      callbacks.onBusy(true); render(); return pending;
    }
    async function save(applyPassword = false) {
      const request = {profile: read()};
      if (applyPassword && vaultAvailable) {
        if ($("profileRememberPassword").checked && ($("profilePassword").value !== "" || !savedPasswordMatches())) { request.passwordAction = "store"; request.password = $("profilePassword").value; }
        else if (!$("profileRememberPassword").checked && (selected()?.passwordSaved || passwordChoiceTouched)) request.passwordAction = "remove";
      }
      const profile = await invoke("profiles/save", request);
      if (closing) return profile;
      editId = profile.id;
      // Refresh only non-secret data; keep the locally typed password until test/connect completes.
      await refresh(editId, true);
      return profile;
    }
    function destination(profile) {
      const requested = activeTarget();
      if (!binding || profile.dbxConnectionId !== binding) return null;
      return {...requested, schema:requested?.schema || linked()?.schema || ""};
    }
    async function connect(automatic = false) {
      if (selected()?.connected) { $("connectionDialog").close(); return; }
      message("正在保存连接配置……");
      const credentials = automatic ? {useSavedPassword:true} : passwordRequest(true);
      const profile = automatic ? read() : await save();
      if (closing) return;
      pendingId = profile.id;
      token = `connect-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      $("profilePassword").value = "";
      message("正在建立执行与控制连接，并检查调试接口……");
      const result = await invoke("profiles/connect", {id: profile.id, expectedProfile:profile, ...credentials, requestToken: token});
      currentId = profile.id;
      if (closing) { await invoke("profiles/disconnect", {id: currentId, requestToken: token}); return; }
      await refresh(currentId);
      if (closing) return;
      await callbacks.onConnected(result.profile, result.status, destination(result.profile));
      if ($("connectionDialog").open) $("connectionDialog").close();
      target = null;
      return true;
    }
    async function disconnect() {
      const id = currentId;
      if (!id) return;
      message("正在关闭两条调试连接……");
      await invoke("profiles/disconnect", {id, requestToken: token});
      currentId = ""; token = "";
      await callbacks.onDisconnected();
      await refresh(editId);
      message(selected()?.passwordSaved ? `连接已断开。已保存密码仍在${vaultLabel}，可直接重新连接。` : "连接已断开，本次密码已从内存清除。");
    }
    async function pickJar() {
      if (closing || selected()?.connected || !$("connectionDialog").open) return;
      pickingJar = true;
      render();
      try {
        const {path} = await invoke("profiles/pickJdbc");
        if (closing || !$("connectionDialog").open || path === null) return;
        if (typeof path !== "string" || !/\.jar$/i.test(path)) throw new Error("请选择本机 JDBC 驱动文件（.jar）。");
        $("profileJdbcJar").value = path;
        message("已填入驱动路径，请确认文件来自可信来源。");
      } catch (error) {
        if (!closing) message(error?.message || "无法打开文件选择窗口，请手动输入驱动绝对路径。", true);
      } finally { pickingJar = false; }
    }
    function cancelPicker() {
      if (pickingJar) host.notify("profiles/cancelPickJdbc", {tabId});
    }
    $("profilePickJar").addEventListener("click", () => run(pickJar));
    window.KingbaseForms.bind("connectionForm", "profileConnect", () => run(connect, true));
    $("profileSave").addEventListener("click", () => run(async () => {await save(true); if(selected()?.passwordSaved && $("profileRememberPassword").checked)$("profilePassword").value = ""; message(selected()?.passwordSaved ? `配置已保存，密码保存在${vaultLabel}。下次留空即可连接。` : "配置已保存，未保存密码。");}, true));
    $("profileTest").addEventListener("click", () => run(async () => {
      message("正在测试两条 JDBC 连接与调试接口……");
      const result = await invoke("profiles/test", {profile: read(), ...passwordRequest()});
      if (!closing) message(`测试通过 · ${result.preflight.database} · 执行 ${result.preflight.targetPid} ／ 控制 ${result.preflight.controlPid}`);
    }, true));
    $("profileDisconnect").addEventListener("click", () => run(disconnect));
    $("dbxRefresh").addEventListener("click", () => run(refreshHosts));
    $("dbxSelect").addEventListener("change", () => {
      const next = $("dbxSelect").value;
      if (next !== target?.id) target = null;
      if (!next && !selected()?.connected) {
        binding = ""; renderHost(); render();
        message(editId ? "保存配置后解除 DBX 关联。" : "");
        return;
      }
      const previous = binding;
      binding = next;
      const match = next ? matchingProfile() : null;
      if (!previous && next && !match && selected() && !selected().connected &&
          !selected().dbxConnectionId && requestedDatabase() === $("profileDatabase").value.trim()) {
        renderHost(); render();
        message("当前配置的库名相同，请核对直连地址。保存后将关联到所选 DBX 连接。");
        return;
      }
      fill(match, next);
    });
    $("profileUrl").addEventListener("paste", event => {
      if (!event.clipboardData) return;
      event.preventDefault();
      applyUrl(event.clipboardData.getData("text/plain"));
    });
    $("profileUrl").addEventListener("change", event => {
      if (event.target.value) applyUrl(event.target.value);
    });
    $("profileUrl").addEventListener("keydown", event => {
      if (event.key !== "Enter" || !event.target.value) return;
      event.preventDefault();
      applyUrl(event.target.value);
    });
    $("profileNew").addEventListener("click", () => {
      const keep = binding && !matchingProfile() ? binding : "";
      if (!keep) target = null;
      fill(null,keep);
      $("profileUrl").focus();
    });
    $("profileSelect").addEventListener("change", () => {
      const row = profiles.find(p => p.id === $("profileSelect").value);
      const next = row?.dbxConnectionId || (!row?.connected && binding && !matchingProfile() ? binding : "");
      if (next !== target?.id) target = null;
      fill(row,next);
    });
    $("profileRememberPassword").addEventListener("change", () => {passwordChoiceTouched = true; render();});
    for(const key of ["host","port","database","username"]) $(fields[key]).addEventListener("input", () => {
      $("profileUrl").setCustomValidity("");
      render();
    });
    $("profileDelete").addEventListener("click", () => {$("profileDeleteText").textContent = `删除连接配置“${selected()?.name}”？`; $("profileDeleteConfirm").hidden = false;});
    $("profileDeleteCancel").addEventListener("click", () => {$("profileDeleteConfirm").hidden = true;});
    $("profileDeleteConfirmButton").addEventListener("click", () => run(async () => {await invoke("profiles/delete", {id: editId}); editId = ""; await refresh(); message("连接配置已删除。");}));
    $("connectionClose").addEventListener("click", () => {if (!pending && !loading) {$("profilePassword").value = ""; $("connectionDialog").close();}});
    $("connectionDialog").addEventListener("cancel", event => {if (pending || loading) event.preventDefault();});
    $("connectionDialog").addEventListener("close", () => {$("profilePassword").value = ""; $("profileUrl").value = ""; $("profileDeleteConfirm").hidden = true;});
    const manager = {
      async open(requested = null) {
        if (pending || loading || closing || callbacks.isLocked()) return;
        if (requested && $("connectionDialog").open) {
          // A second context push must not discard a partially entered profile.
          if (requested.id === binding && requested.database === requestedDatabase()) {
            target = requested;
            renderHost();
          } else message("请先完成或关闭当前连接设置，再从 DBX 打开其他目标。",true);
          return;
        }
        loading = true;
        callbacks.onBusy(true);
        target = requested;
        render();
        let automatic = false;
        try {
          await Promise.all([refreshHosts(), refresh(currentId || editId)]);
          if (closing) return;
          if (requested) {
            binding = requested.id;
            const row = matchingProfile();
            fill(row,binding);
            if (row && linked() && !linked().readOnly) {
              if (row.connected) {
                await callbacks.onConnected(row, null, destination(row));
                if ($("connectionDialog").open) $("connectionDialog").close();
                target = null;
                return;
              }
              automatic = !!(row.passwordSaved && vaultAvailable && requestedDatabase() && !requested.restored);
            }
          }
        } catch(error) {message(error.message || String(error), true);}
        finally {loading = false; callbacks.onBusy(false); render();}
        if (automatic) {
          const connected = await run(() => connect(true), true);
          if (closing || connected) return;
        }
        if (!$("connectionDialog").open) $("connectionDialog").showModal();
        (selected()?.connected || savedPasswordMatches() ? $("profileConnect") :
          !$("profileHost").value ? $("profileUrl") : $("profilePassword")).focus();
      },
      async dispose() {
        closing = true;
        cancelPicker();
        if (pending) await pending;
        if (currentId) await invoke("profiles/disconnect", {id: currentId, requestToken: token});
        $("profilePassword").value = "";
      },
      notifyClose() {
        closing = true; $("profilePassword").value = "";
        cancelPicker();
        const id = pendingId || currentId;
        if (id) host.notify("profiles/disconnect", {id, tabId, requestToken: token});
      }
    };
    return manager;
  }
});
