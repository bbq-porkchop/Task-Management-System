import { Navigate, Route, Routes } from "react-router";
import AuthenticatedLayout from "./components/AuthenticatedLayout.jsx";
import ApplicationsPage from "./pages/ApplicationsPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import PlansAndTasksPage from "./pages/PlansAndTasksPage.jsx";
import TaskBoardPage from "./pages/TaskBoardPage.jsx";
import UserManagementPage from "./pages/UserManagementPage.jsx";

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route element={<AuthenticatedLayout />}>
        <Route path="/applications" element={<ApplicationsPage />} />
        <Route path="/applications/:acronym/plans-tasks" element={<PlansAndTasksPage />} />
        <Route path="/applications/:acronym/task-board" element={<TaskBoardPage />} />
        <Route path="/user-management" element={<UserManagementPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

export default App;
