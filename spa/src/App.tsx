import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./lib/auth";
import { Layout } from "./components/Layout";
import { Home } from "./pages/Home";
import { Templates } from "./pages/Templates";
import { TemplateDetail } from "./pages/TemplateDetail";
import { SharedTemplate } from "./pages/SharedTemplate";
import { SignIn } from "./pages/SignIn";
import { SignUp } from "./pages/SignUp";
import { ForgotPassword } from "./pages/ForgotPassword";
import { ResetPassword } from "./pages/ResetPassword";
import { DashboardLayout } from "./pages/dashboard/DashboardLayout";
import { Favorites, RecentlyViewed, Collections, SharedWithMe } from "./pages/dashboard/SimplePages";
import { Designs } from "./pages/dashboard/Designs";
import { Purchases } from "./pages/dashboard/Purchases";
import { CollectionDetail } from "./pages/dashboard/CollectionDetail";
import { Payments } from "./pages/dashboard/Payments";
import { Settings } from "./pages/dashboard/Settings";
import { DashboardMore } from "./pages/dashboard/More";
import { PrintOrders } from "./pages/dashboard/PrintOrders";
import { Support } from "./pages/dashboard/Support";
import { Integrations } from "./pages/dashboard/CreatorPages";
import { PosterTemplates } from "./pages/dashboard/PosterTemplates";
import { Blog, BlogPost } from "./pages/Blog";
import { Bundles, BundleDetail } from "./pages/Bundles";
import { About, HowItWorks, Pricing, /* Delivery, (PHASE 2 (printing)) */ Faqs, Terms, Privacy, Refunds, Contact, Offers } from "./pages/Info";
// PHASE 2 (printing): printing is hidden until the next phase.
// import { Printing } from "./pages/Printing";
import { BuilderPage, DesignEditorPage, DesignStudioPage, GuestEditPage } from "./pages/DesignPages";
import { EditorRedirect } from "./pages/EditorRedirect";
import { DashboardEvents } from "./pages/dashboard/Events";
import { EventPage } from "./pages/EventPage";
import { CheckoutCallback } from "./pages/CheckoutCallback";
import { Section } from "./components/ui";
import { AdminLayout } from "./pages/admin/AdminLayout";
import { AdminReports } from "./pages/admin/AdminReports";
import { AdminOrders } from "./pages/admin/AdminOrders";
import { AdminPromotions } from "./pages/admin/AdminPromotions";
import { AdminOverview } from "./pages/admin/AdminOverview";
import { AdminTemplates } from "./pages/admin/AdminTemplates";
import { AdminCategories } from "./pages/admin/AdminCategories";
import { AdminBundles } from "./pages/admin/AdminBundles";
// import { AdminPricing } from "./pages/admin/AdminPricing"; // PHASE 2 (printing)
import { AdminBlog } from "./pages/admin/AdminBlog";
import { AdminHero } from "./pages/admin/AdminHero";
import { AdminTools } from "./pages/admin/AdminTools";
import { AdminBanners } from "./pages/admin/AdminBanners";
import { AdminUsers } from "./pages/admin/AdminUsers";
import { AdminMessages } from "./pages/admin/AdminMessages";
import { AdminPrintOrders } from "./pages/admin/AdminPrintOrders";

function NotFound() {
  return <Section className="py-24 text-center text-muted-foreground">Page not found.</Section>;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Bare, embeddable event page (no site chrome) for iframes. */}
          <Route path="/embed/events/:slug" element={<div className="min-h-screen bg-white"><EventPage embed /></div>} />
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
              <Route path="collections" element={<Collections />} />
              <Route path="collections/:id" element={<CollectionDetail />} />
              <Route path="recently-viewed" element={<RecentlyViewed />} />
              <Route path="purchases" element={<Purchases />} />
              <Route path="print-orders" element={<PrintOrders />} />
              <Route path="payments" element={<Payments />} />
              <Route path="events" element={<DashboardEvents />} />
              <Route path="poster-templates" element={<PosterTemplates />} />
              <Route path="integrations" element={<Integrations />} />
              <Route path="settings" element={<Settings />} />
              <Route path="more" element={<DashboardMore />} />
              <Route path="support" element={<Support />} />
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
      </AuthProvider>
    </BrowserRouter>
  );
}
