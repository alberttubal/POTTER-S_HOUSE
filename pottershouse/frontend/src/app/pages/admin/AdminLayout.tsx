import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router";
import { LayoutDashboard, CalendarDays, Upload, Users, Settings, LogOut, Package, CircleHelp, Menu, X } from "lucide-react";
import { clearToken } from "../../lib/auth";

const navItems = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { to: "/admin/bookings", label: "Bookings", icon: CalendarDays },
  { to: "/admin/packages", label: "Packages", icon: Package },
  { to: "/admin/uploads", label: "Uploads", icon: Upload },
  { to: "/admin/testimonials", label: "Testimonials", icon: Users },
  { to: "/admin/faqs", label: "FAQs", icon: CircleHelp },
  { to: "/admin/settings", label: "Settings", icon: Settings }
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const logout = () => {
    clearToken();
    navigate("/admin/login");
  };

  const navigation = (
    <nav className="flex-1 p-4 space-y-2">
      {navItems.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end
          onClick={() => setMenuOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-3 px-4 py-3 rounded-lg font-medium transition-colors ${
              isActive ? "bg-[#c83d26] text-white" : "text-stone-300 hover:bg-stone-800"
            }`
          }
        >
          <item.icon className="w-5 h-5" />
          {item.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-stone-100 flex">
      <aside className="w-64 bg-stone-900 text-white hidden md:flex flex-col">
        <div className="p-6 border-b border-stone-800">
          <h2 className="text-xl font-bold uppercase tracking-widest text-[#c83d26]">Admin Portal</h2>
        </div>
        {navigation}
        <div className="p-4 border-t border-stone-800">
          <button
            onClick={logout}
            className="flex items-center gap-3 px-4 py-3 text-stone-300 hover:text-white transition-colors"
          >
            <LogOut className="w-5 h-5" /> Logout
          </button>
        </div>
      </aside>

      {menuOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-black/40"
            onClick={() => setMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-stone-900 text-white flex flex-col shadow-xl">
            <div className="p-6 border-b border-stone-800 flex items-center justify-between">
              <h2 className="text-xl font-bold uppercase tracking-widest text-[#c83d26]">Admin Portal</h2>
              <button type="button" aria-label="Close navigation" onClick={() => setMenuOpen(false)}>
                <X className="w-6 h-6" />
              </button>
            </div>
            {navigation}
            <div className="p-4 border-t border-stone-800">
              <button
                onClick={logout}
                className="flex items-center gap-3 px-4 py-3 text-stone-300 hover:text-white transition-colors"
              >
                <LogOut className="w-5 h-5" /> Logout
              </button>
            </div>
          </aside>
        </div>
      )}

      <main className="flex-1 min-w-0">
        <div className="md:hidden flex items-center justify-between bg-stone-900 text-white px-4 py-3">
          <h2 className="font-bold uppercase tracking-widest text-[#c83d26]">Admin Portal</h2>
          <button type="button" aria-label="Open navigation" onClick={() => setMenuOpen(true)}>
            <Menu className="w-6 h-6" />
          </button>
        </div>
        <div className="p-6 md:p-8">{children}</div>
      </main>
    </div>
  );
}
