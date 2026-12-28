import { createBrowserRouter, Navigate, RouterProvider, ScrollRestoration, Outlet } from "react-router-dom";
import { Leave } from "./pages/Leave";
import { Own } from "./pages/Own";
import { StudioPage } from "./pages/Studio";
import { Wall } from "./pages/Wall";

const router = createBrowserRouter([
  {
    element: <><Outlet /><ScrollRestoration /></>,
    children: [
      { path: "/", element: <Wall /> },
      { path: "/avsluta/:token", element: <Leave /> },
      { path: "/egen", element: <Own /> },
      { path: "/:place", element: <StudioPage /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);

export const App = () => <RouterProvider router={router} />;
