"use strict";
// Only use the public, secret-free DBX workbench contract. A host ID is a
// lookup key, never a debugger session ID or a substitute for a JDBC URL.
window.KingbaseDBX = (() => {
  const validId = id => typeof id === "string" && /^[a-zA-Z0-9._:/-]{1,256}$/.test(id);
  const field = value => typeof value === "string" ? value.trim() : "";
  function context(raw) {
    if (!raw || raw.launcher || raw.packageName || field(raw.dbType).toLowerCase() !== "kingbase") return null;
    const id = raw.connectionId || raw.id;
    if (!validId(id) || (raw.id && raw.id !== id)) return null;
    const routine = field(raw.routine);
    if (routine && !["PROCEDURE","FUNCTION"].includes(raw.routineType)) return null;
    return {id, name:field(raw.name), database:field(raw.database), schema:field(raw.schema),
      routine, kind:routine ? (raw.routineType === "FUNCTION" ? "f" : "p") : "", restored:raw.restored === true};
  }
  async function list(host) {
    if (!host.capabilities?.connectionsApi) return [];
    const rows = await (host.getConnections ? host.getConnections() :
      host.listConnections ? host.listConnections({all:true}) : host.connections.list({all:true}));
    if (!Array.isArray(rows)) throw new Error("DBX 连接列表不可用");
    return rows.filter(row => validId(row?.id) && field(row.dbType || row.dialect).toLowerCase() === "kingbase")
      .map(row => ({id:row.id, name:field(row.name) || row.id, database:field(row.database),
        schema:field(row.schema), connected:!!(row.connected || row.isConnected), readOnly:row.readOnly === true}));
  }
  function parseUrl(input) {
    const raw = input.trim();
    const invalid = () => { throw new Error("请粘贴完整的金仓连接 URL，支持单个主机和端口。"); };
    if (raw.length > 8192 || /[\s\\#\x00-\x1f]/.test(raw)) invalid();
    // Parse the raw path instead of URL.pathname, which normalizes dot segments.
    const parts = raw.match(/^(?:jdbc:)?kingbase8:\/\/([^/?]+)(?:\/([^/?]*))?(?:\?(.*))?$/i);
    if (!parts) invalid();
    const [,authority,path="",query=""] = parts;
    const endpoint = authority.split("@");
    if (endpoint.length > 2 || (endpoint.length === 2 && endpoint[0].includes(":")) || /(?:^|&)(?:password|pwd|pass)=/i.test(query))
      throw new Error("请复制不含密码的「连接 URL」，密码请单独输入。");
    if (query) throw new Error("链接含 SSL 或其他连接参数，调试器不支持自动导入这些参数。请核对直连要求。");
    const server = endpoint.pop();
    if (!/^(?:\[[\da-f:.]+\]|[\w.-]+)(?::\d{1,5})?$/i.test(server)) invalid();
    let address, username, database;
    try {
      address = new URL("kingbase8://" + server);
      username = decodeURIComponent(endpoint[0] || "");
      database = decodeURIComponent(path);
    } catch { invalid(); }
    const host = address.hostname.replace(/^\[|\]$/g,""), port = Number(address.port || 54321);
    if (!host || !port || [host,username,database].some(s => s.length > 256 || s.trim() !== s || /[\x00-\x1f\x7f]/.test(s))) invalid();
    return {host, port, database, username};
  }
  function endpoint(profile) {
    if (!profile?.host) return "";
    const {host,username,port,database} = profile;
    const displayHost = host.includes(":") && !host.startsWith("[") ? "[" + host + "]" : host;
    return (username ? username + "@" : "") + displayHost + ":" + port + "/" + database;
  }
  return Object.freeze({list, context, parseUrl, endpoint});
})();
