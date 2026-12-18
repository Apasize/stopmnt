import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { SuiviProvider } from "./contexts/SuiviContext";
import Layout from "./components/Layout";
import Login from "./pages/Login";

import Dashboard from "./pages/Dashboard";
import Patients from "./pages/Patients";
import Alertes from "./pages/Alertes";
import Rapports from "./pages/Rapports";
import Admin from "./pages/Admin";

import PatientDetail from "./pages/PatientDetail";
import NouveauPatient from "./pages/NouveauPatient";
import Carte from "./pages/Carte";
import Supervision from "./pages/Supervision";
import Profil from "./pages/Profil";

// L'épidémiologiste n'a que des chiffres agrégés : il arrive sur les rapports
const accueil = (u) => (u?.role === "epidemio" ? "/rapports" : "/dashboard");

function PrivateRoute({ children, roles }) {
  const { user, loading } = useAuth();
  if (loading)
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-bleu" />
      </div>
    );
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role))
    return <Navigate to={accueil(user)} replace />;
  return <Layout>{children}</Layout>;
}

function AppRoutes() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route
        path="/login"
        element={user ? <Navigate to={accueil(user)} replace /> : <Login />}
      />
      <Route
        path="/dashboard"
        element={
          <PrivateRoute roles={["medecin", "admin"]}>
            <Dashboard />
          </PrivateRoute>
        }
      />
      <Route
        path="/patients"
        element={
          <PrivateRoute roles={["medecin", "admin"]}>
            <Patients />
          </PrivateRoute>
        }
      />
      <Route
        path="/patients/nouveau"
        element={
          <PrivateRoute roles={["medecin", "admin"]}>
            <NouveauPatient />
          </PrivateRoute>
        }
      />
      <Route
        path="/patients/:id"
        element={
          <PrivateRoute roles={["medecin", "admin"]}>
            <PatientDetail />
          </PrivateRoute>
        }
      />
      <Route
        path="/alertes"
        element={
          <PrivateRoute roles={["medecin", "admin"]}>
            <Alertes />
          </PrivateRoute>
        }
      />
      <Route
        path="/carte"
        element={
          <PrivateRoute roles={["medecin", "admin"]}>
            <Carte />
          </PrivateRoute>
        }
      />
      <Route
        path="/supervision"
        element={
          <PrivateRoute roles={["medecin", "admin"]}>
            <Supervision />
          </PrivateRoute>
        }
      />
      <Route
        path="/profil"
        element={
          <PrivateRoute>
            <Profil />
          </PrivateRoute>
        }
      />
      <Route
        path="/rapports"
        element={
          <PrivateRoute>
            <Rapports />
          </PrivateRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <PrivateRoute roles={["admin"]}>
            <Admin />
          </PrivateRoute>
        }
      />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <SuiviProvider>
          <AppRoutes />
        </SuiviProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
