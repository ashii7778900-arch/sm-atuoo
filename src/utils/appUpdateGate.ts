export interface UpdateGateInput {
  clientSeenVersion: string | null;
  clientSeenReleaseId: string | null;
  clientBundleBuildId?: string | null;
  serverVersion?: string | null;
  serverReleaseId?: string | null;
  serverBuildId?: string | null;
  forceUpdateRequired?: boolean;
  swUpdateAvailable?: boolean;
  isAdmin?: boolean;
}

export interface UpdateGateResult {
  hasAppUpdate: boolean;
  isMandatoryLock: boolean;
  updateReason: "mandatory_release" | "version_bump" | "build_mismatch" | "sw_update" | "none";
}

export function evaluateAppUpdateState(input: UpdateGateInput): UpdateGateResult {
  const swUpdate = Boolean(input.swUpdateAvailable);

  const hasReleaseMismatch =
    Boolean(input.clientSeenReleaseId) &&
    Boolean(input.serverReleaseId) &&
    input.clientSeenReleaseId !== input.serverReleaseId;

  const hasVersionBump =
    Boolean(input.clientSeenVersion) &&
    Boolean(input.serverVersion) &&
    input.clientSeenVersion !== input.serverVersion;

  const hasBuildMismatch =
    Boolean(input.clientBundleBuildId) &&
    Boolean(input.serverBuildId) &&
    input.clientBundleBuildId !== input.serverBuildId;

  const hasAppUpdate = swUpdate || hasReleaseMismatch || hasVersionBump || hasBuildMismatch;

  const isMandatoryLock =
    !input.isAdmin &&
    Boolean(input.forceUpdateRequired) &&
    (hasReleaseMismatch || hasVersionBump || hasBuildMismatch || swUpdate);

  let updateReason: UpdateGateResult["updateReason"] = "none";
  if (isMandatoryLock) updateReason = "mandatory_release";
  else if (hasVersionBump || hasReleaseMismatch) updateReason = "version_bump";
  else if (hasBuildMismatch) updateReason = "build_mismatch";
  else if (swUpdate) updateReason = "sw_update";

  return {
    hasAppUpdate,
    isMandatoryLock,
    updateReason,
  };
}
