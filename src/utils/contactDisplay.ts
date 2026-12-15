export function formatUserIdentity(
  email: string,
  phone?: string,
  username?: string,
  isSelfOrAdmin = false
): string {
  if (isSelfOrAdmin) {
    const isSynthetic = email.endsWith("@phone.local");
    if (isSynthetic) {
      return phone || email;
    }
    if (phone) {
      return `${phone} · ${email}`;
    }
    return email;
  }
  if (username) {
    const clean = username.replace(/^@+/, "");
    return `@${clean}`;
  }
  const prefix = email.split("@")[0] || "user";
  return `@${prefix.replace(/[^a-zA-Z0-9_]/g, "_")}`;
}

export function formatPublicUserBadge(name: string, username?: string, email?: string): string {
  if (username) {
    return `@${username.replace(/^@+/, "")}`;
  }
  if (name && name.trim()) {
    return `@${name.toLowerCase().replace(/[^a-z0-9_]/g, "_")}`;
  }
  if (email) {
    return `@${email.split("@")[0].replace(/[^a-zA-Z0-9_]/g, "_")}`;
  }
  return "@member";
}

export function getPrimaryContactLabel(
  email: string,
  phone?: string,
  username?: string,
  isSelfOrAdmin = false
): string {
  if (isSelfOrAdmin) {
    if (email.endsWith("@phone.local")) {
      return phone || "Phone Member";
    }
    return phone || email;
  }
  if (username) {
    return `@${username.replace(/^@+/, "")}`;
  }
  return `@${email.split("@")[0]}`;
}
