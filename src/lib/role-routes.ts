/**
 * Maps each authenticated user role to its canonical home/dashboard route.
 */
export function getDashboardPathForRole(role: string | null | undefined): string {
  switch (role) {
    case "CLIENT":
      return "/dashboard";
    case "PROFESSIONAL":
      return "/professional/dashboard";
    case "ADMIN":
      return "/admin";
    default:
      return "/login";
  }
}
