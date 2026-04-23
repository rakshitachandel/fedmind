import { Routes, Route } from 'react-router';
import { useEffect } from 'react';
import LandingPage from './pages/Landing';
import SignUpPage from './pages/SignUp';
import LoginPage from './pages/LoginPage';
import EmotionDetection from './pages/EmotionDetectionPage';
import Dashboard from './pages/Dashboard';
import { PrivateRoute } from './utils/ProtectedRoute';
import TopBar from './components/TopBar';
import SurveyPage from './pages/SurveyPage';
import { useAuthStore } from './stores/useAuth';
import ResultPage from './pages/result';
import ChatbotPage from './pages/chatbot';
import ChatLayout from './pages/ChatLayout';
import SplashScreen from './pages/SplashScreen';
import AdminDashboard from './pages/AdminDashboard';

function App() {
  const init = useAuthStore((s) => s.init);

  useEffect(() => {
    init();
  }, [init]);

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/signIn" element={<LoginPage />} />
      <Route path="/signUp" element={<SignUpPage />} />

      <Route element={<TopBar />}>
        <Route element={<PrivateRoute />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/survey" element={<SurveyPage />} />
          <Route path="/emotion-detection" element={<EmotionDetection />} />
          <Route path="/result" element={<ResultPage />} />
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/chats" element={<ChatLayout />}>
            <Route index element={<ChatbotPage />} />
            <Route path=":chatId" element={<ChatbotPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<SplashScreen />} />
    </Routes>
  );
}

export default App;
