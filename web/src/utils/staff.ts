/** 员工列表本地搜索：姓名或工号（account）的忽略大小写子串匹配 */
export function matchesStaffQuery(
  name: string,
  account: string,
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) {
    return true;
  }
  return (
    name.toLowerCase().includes(q) || account.toLowerCase().includes(q)
  );
}
