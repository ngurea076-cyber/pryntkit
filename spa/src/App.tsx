import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { lazy, Suspense } from "react";
import { AuthProvider } from "./lib/auth";
import { Layout } from "./components/Layout";
import { RouteSkeleton } from "./components/loading/skeletons";
const Home = lazy(() => import("./pages/Home").then((m) => ({ default: m.Home })));
const Templates = lazy(() => import("./pages/Templates").then((m) => ({ default: m.Templates })));
const TemplateDetail = lazy(() => import("./pages/TemplateDetail").then((m) => ({ default: m.TemplateDetail })));
const SharedTemplate = lazy(() => import("./pages/SharedTemplate").then((m) => ({ default: m.SharedTemplate })));
const DuplicateDesignPage = lazy(() => import("./pages/DesignPages").then((m) => ({ default: m.DuplicateDesignPage })));
const SignIn = lazy(() => import("./pages/SignIn").then((m) => ({ default: m.SignIn })));
const SignUp = lazy(() => import("./pages/SignUp").then((m) => ({ default: m.SignUp })));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword").then((m) => ({ default: m.ForgotPassword })));
const ResetPassword = lazy(() => import("./pages/ResetPassword").then((m) => ({ default: m.ResetPassword })));
const DashboardLayout = lazy(() => import("./pages/dashboard/DashboardLayout").then((m) => ({ default: m.DashboardLayout })));
const Favorites = lazy(() => import("./pages/dashboard/SimplePages").then((m) => ({ default: m.Favorites })));
const RecentlyViewed = lazy(() => import("./pages/dashboard/SimplePages").then((m) => ({ default: m.RecentlyViewed })));
const SharedWithMe = lazy(() => import("./pages/dashboard/SimplePages").then((m) => ({ default: m.SharedWithMe })));
const Designs = lazy(() => import("./pages/dashboard/Designs").then((m) => ({ default: m.Designs })));
const Purchases = lazy(() => import("./pages/dashboard/Purchases").then((m) => ({ default: m.Purchases })));
const Payments = lazy(() => import("./pages/dashboard/Payments").then((m) => ({ default: m.Payments })));
const Settings = lazy(() => import("./pages/dashboard/Settings").then((m) => ({ default: m.Settings })));
const DashboardMore = lazy(() => import("./pages/dashboard/More").then((m) => ({ default: m.DashboardMore })));
const PrintOrders = lazy(() => import("./pages/dashboard/PrintOrders").then((m) => ({ default: m.PrintOrders })));
const Integrations = lazy(() => import("./pages/dashboard/CreatorPages").then((m) => ({ default: m.Integrations })));
const PosterTemplates = lazy(() => import("./pages/dashboard/PosterTemplates").then((m) => ({ default: m.PosterTemplates })));
const Blog = lazy(() => import("./pages/Blog").then((m) => ({ default: m.Blog })));
const BlogPost = lazy(() => import("./pages/Blog").then((m) => ({ default: m.BlogPost })));
const Bundles = lazy(() => import("./pages/Bundles").then((m) => ({ default: m.Bundles })));
const BundleDetail = lazy(() => import("./pages/Bundles").then((m) => ({ default: m.BundleDetail })));
const About = lazy(() => import("./pages/Info").then((m) => ({ default: m.About })));
const HowItWorks = lazy(() => import("./pages/Info").then((m) => ({ default: m.HowItWorks })));
const Pricing = lazy(() => import("./pages/Info").then((m) => ({ default: m.Pricing })));
const Faqs = lazy(() => import("./pages/Info").then((m) => ({ default: m.Faqs })));
const Terms = lazy(() => import("./pages/Info").then((m) => ({ default: m.Terms })));
const Privacy = lazy(() => import("./pages/Info").then((m) => ({ default: m.Privacy })));
const Refunds = lazy(() => import("./pages/Info").then((m) => ({ default: m.Refunds })));
const Contact = lazy(() => import("./pages/Info").then((m) => ({ default: m.Contact })));
const Offers = lazy(() => import("./pages/Info").then((m) => ({ default: m.Offers })));
// PHASE 2 (printing): printing is hidden until the next phase.
// import { Printing } from "./pages/Printing";
const BuilderPage = lazy(() => import("./pages/DesignPages").then((m) => ({ default: m.BuilderPage })));
const DesignEditorPage = lazy(() => import("./pages/DesignPages").then((m) => ({ default: m.DesignEditorPage })));
const DesignStudioPage = lazy(() => import("./pages/DesignPages").then((m) => ({ default: m.DesignStudioPage })));
const GuestEditPage = lazy(() => import("./pages/DesignPages").then((m) => ({ default: m.GuestEditPage })));
const EditorRedirect = lazy(() => import("./pages/EditorRedirect").then((m) => ({ default: m.EditorRedirect })));
const DashboardEvents = lazy(() => import("./pages/dashboard/Events").then((m) => ({ default: m.DashboardEvents })));
const EventPage = lazy(() => import("./pages/EventPage").then((m) => ({ default: m.EventPage })));
const CheckoutCallback = lazy(() => import("./pages/CheckoutCallback").then((m) => ({ default: m.CheckoutCallback })));
import { Section } from "./components/ui";
const AdminLayout = lazy(() => import("./pages/admin/AdminLayout").then((m) => ({ default: m.AdminLayout })));
const AdminReports = lazy(() => import("./pages/admin/AdminReports").then((m) => ({ default: m.AdminReports })));
const AdminOrders = lazy(() => import("./pages/admin/AdminOrders").then((m) => ({ default: m.AdminOrders })));
const AdminPromotions = lazy(() => import("./pages/admin/AdminPromotions").then((m) => ({ default: m.AdminPromotions })));
const AdminOverview = lazy(() => import("./pages/admin/AdminOverview").then((m) => ({ default: m.AdminOverview })));
const AdminTemplates = lazy(() => import("./pages/admin/AdminTemplates").then((m) => ({ default: m.AdminTemplates })));
const AdminCategories = lazy(() => import("./pages/admin/AdminCategories").then((m) => ({ default: m.AdminCategories })));
const AdminBundles = lazy(() => import("./pages/admin/AdminBundles").then((m) => ({ default: m.AdminBundles })));
// import { AdminPricing } from "./pages/admin/AdminPricing"; // PHASE 2 (printing)
const AdminBlog = lazy(() => import("./pages/admin/AdminBlog").then((m) => ({ default: m.AdminBlog })));
const AdminHero = lazy(() => import("./pages/admin/AdminHero").then((m) => ({ default: m.AdminHero })));
const AdminTools = lazy(() => import("./pages/admin/AdminTools").then((m) => ({ default: m.AdminTools })));
const AdminBanners = lazy(() => import("./pages/admin/AdminBanners").then((m) => ({ default: m.AdminBanners })));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers").then((m) => ({ default: m.AdminUsers })));
const AdminMessages = lazy(() => import("./pages/admin/AdminMessages").then((m) => ({ default: m.AdminMessages })));
const AdminPrintOrders = lazy(() => import("./pages/admin/AdminPrintOrders").then((m) => ({ default: m.AdminPrintOrders })));

function NotFound() {
  return <Section className="py-24 text-center text-muted-foreground">Page not found.</Section>;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<RouteSkeleton />}>
        <Routes>
          {/* Bare, embeddable event page (no site chrome) for iframes. */}
          <Route path="/embed/events/:slug" element={<Suspense fallback={<RouteSkeleton />}><div className="min-h-screen bg-white"><EventPage embed /></div></Suspense>} />
          <Route element={<Layout />}>
            <Route path="/sign-in" element={<SignIn />} />
            <Route path="/sign-up" element={<SignUp />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/" element={<Home />} />
            <Route path="/templates" element={<Templates />} />
            <Route path="/templates/:slug" element={<TemplateDetail />} />
            <Route path="/templates/:slug/edit" element={<GuestEditPage />} />
            <Route path="/shared/:slug" element={<SharedTemplate />} />
            <Route path="/designs/:id/duplicate" element={<DuplicateDesignPage />} />
            <Route path="/designs/:id" element={<DesignEditorPage />} />
            <Route path="/builder/:id" element={<BuilderPage />} />
            <Route path="/design-studio/:id" element={<DesignStudioPage />} />
            {/* Old links from the form-based editor. */}
            <Route path="/editor/:slug" element={<EditorRedirect />} />
            <Route path="/editor/design/:id" element={<EditorRedirect />} />
            <Route path="/bundles" element={<Bundles />} />
            <Route path="/bundles/:slug" element={<BundleDetail />} />
            {/* PHASE 2 (printing): <Route path="/printing" element={<Printing />} /> */}
            <Route path="/about" element={<About />} />
            <Route path="/how-it-works" element={<HowItWorks />} />
            <Route path="/pricing" element={<Pricing />} />
            {/* PHASE 2 (printing): <Route path="/delivery" element={<Delivery />} /> */}
            <Route path="/faqs" element={<Faqs />} />
            <Route path="/offers" element={<Offers />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/refunds" element={<Refunds />} />
            <Route path="/blog" element={<Blog />} />
            <Route path="/blog/:slug" element={<BlogPost />} />
            <Route path="/dashboard" element={<DashboardLayout />}>
              <Route index element={<Navigate to="designs" replace />} />
              <Route path="designs" element={<Designs />} />
              <Route path="shared" element={<SharedWithMe />} />
              <Route path="favorites" element={<Favorites />} />
              <Route path="collections" element={<Navigate to="/bundles" replace />} />
              <Route path="collections/:id" element={<Navigate to="/bundles" replace />} />
              <Route path="recently-viewed" element={<RecentlyViewed />} />
              <Route path="purchases" element={<Purchases />} />
              <Route path="print-orders" element={<PrintOrders />} />
              <Route path="payments" element={<Payments />} />
              <Route path="events" element={<DashboardEvents />} />
              <Route path="poster-templates" element={<PosterTemplates />} />
              <Route path="integrations" element={<Integrations />} />
              <Route path="settings" element={<Settings />} />
              <Route path="more" element={<DashboardMore />} />
              <Route path="support" element={<Navigate to="/dashboard/settings#support" replace />} />
            </Route>
            <Route path="/events/:slug" element={<EventPage />} />
            <Route path="/checkout/callback" element={<CheckoutCallback />} />

            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminOverview />} />
              <Route path="reports" element={<AdminReports />} />
              <Route path="orders" element={<AdminOrders />} />
              <Route path="print-orders" element={<AdminPrintOrders />} />
              <Route path="promotions" element={<AdminPromotions />} />
              <Route path="templates" element={<AdminTemplates />} />
              <Route path="categories" element={<AdminCategories />} />
              <Route path="bundles" element={<AdminBundles />} />
              {/* PHASE 2 (printing): <Route path="pricing" element={<AdminPricing />} /> */}
              <Route path="blog" element={<AdminBlog />} />
              <Route path="hero" element={<AdminHero />} />
              <Route path="tools" element={<AdminTools />} />
              <Route path="banners" element={<AdminBanners />} />
              <Route path="users" element={<AdminUsers />} />
              <Route path="messages" element={<AdminMessages />} />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
}
