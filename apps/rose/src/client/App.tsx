import { createBrowserRouter, Navigate, RouterProvider, ScrollRestoration, Outlet } from "react-router-dom";
import { Backgrounds, KIT } from "./pages/Backgrounds";
import { Leave } from "./pages/Leave";
import { Own } from "./pages/Own";
import { Several } from "./pages/Several";
import { Parks, PARKS } from "./pages/Parks";
import { PhotoPage, Photos } from "./pages/Photo";
import { Signs, SKY, SKY_BEFORE, SkyBefore, SkyPage } from "./pages/Sky";
import { StudioPage } from "./pages/Studio";
import { Wall } from "./pages/Wall";

const router = createBrowserRouter([
  {
    element: <><Outlet /><ScrollRestoration /></>,
    children: [
      { path: "/", element: <Wall /> },
      { path: "/avsluta/:token", element: <Leave /> },
      { path: "/egen", element: <Own /> },
      { path: "/flera", element: <Several /> },
      { path: PARKS, element: <Parks /> },
      { path: SKY, element: <Signs /> },
      { path: `${SKY}/:sign`, element: <SkyPage /> },
      { path: `${SKY_BEFORE}/:sign?`, element: <SkyBefore /> },
      { path: KIT, element: <Backgrounds /> },
      { path: "/foto", element: <Photos /> },
      { path: "/foto/:id", element: <PhotoPage /> },
      { path: "/:place", element: <StudioPage /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);

export const App = () => <RouterProvider router={router} />;
