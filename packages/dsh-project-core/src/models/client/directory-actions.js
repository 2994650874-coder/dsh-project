function record(value) {
  return value !== null && (typeof value === "object" || typeof value === "function") ? value : void 0;
}
function method(owner, name) {
  const value = record(owner)?.[name];
  return typeof value === "function" ? value.bind(owner) : void 0;
}
function sessionOf(remote) {
  try {
    return record(remote)?.session;
  } catch {
    return void 0;
  }
}
function remoteValue(response) {
  const result = record(response);
  if (result?.ok === true) return result.value;
  if (result?.ok === false) {
    const message = record(result.error)?.message;
    throw new Error(typeof message === "string" ? message : typeof result.error === "string" ? result.error : "DSH directory operation failed");
  }
  throw new Error("DSH returned an invalid directory operation response");
}
function liveDirectoryActions(resolve) {
  const current = () => createDirectoryActions(resolve());
  const pickDirectory = async () => {
    const pick = current().pickDirectory;
    if (pick === void 0) throw new Error("DSH directory picker is unavailable");
    return pick();
  };
  const openPath = async (path) => {
    const open = current().openPath;
    if (open === void 0) throw new Error("DSH directory opener is unavailable");
    await open(path);
  };
  const canOpenPath = async () => {
    const canOpen = current().canOpenPath;
    return canOpen === void 0 ? false : canOpen();
  };
  const actions = {};
  Object.defineProperties(actions, {
    pickDirectory: {
      enumerable: true,
      get: () => current().pickDirectory === void 0 ? void 0 : pickDirectory
    },
    openPath: {
      enumerable: true,
      get: () => current().openPath === void 0 ? void 0 : openPath
    },
    canOpenPath: {
      enumerable: true,
      get: () => current().canOpenPath === void 0 ? void 0 : canOpenPath
    }
  });
  return actions;
}
function createDirectoryActions(services) {
  if (typeof services === "function") return liveDirectoryActions(services);
  const actions = {};
  const pick = method(services.nativePicker, "pick") ?? method(services.uiWorkspace, "pickDirectory") ?? method(services.workspaces, "pickDirectory");
  if (pick !== void 0) {
    actions.pickDirectory = async () => {
      const path = await pick();
      if (path === null || path === "") return null;
      if (typeof path === "string") return path;
      throw new Error("DSH directory picker returned an invalid path");
    };
  }
  const session = sessionOf(services.remote);
  const open = method(session, "openWorkspacePath");
  if (open !== void 0) {
    const canOpen = method(session, "canOpenWorkspacePath");
    actions.canOpenPath = async () => {
      if (canOpen === void 0) return true;
      const available = remoteValue(await canOpen());
      if (typeof available !== "boolean") throw new Error("DSH returned an invalid directory capability response");
      return available;
    };
    actions.openPath = async (path) => {
      const result = record(remoteValue(await open({ path })));
      if (result?.opened !== true) throw new Error("DSH did not open the directory");
    };
  } else {
    const legacyOpen = method(services.workspaces, "openPath");
    if (legacyOpen !== void 0) {
      actions.canOpenPath = async () => true;
      actions.openPath = async (path) => {
        await legacyOpen(path);
      };
    }
  }
  return actions;
}
export {
  createDirectoryActions
};
