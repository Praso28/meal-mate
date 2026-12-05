import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';

interface DemoInfo {
  enabled: boolean;
  password?: string;
  accounts?: { role: string; email: string }[];
}

const REPO_URL = 'https://github.com/Praso28/meal-mate';

const features = [
  {
    icon: 'fa-hand-holding-heart',
    color: 'bg-orange-100 text-orange-500',
    title: 'Reduce food waste',
    text: 'Restaurants, grocery stores and households list surplus food instead of throwing it away.',
  },
  {
    icon: 'fa-truck',
    color: 'bg-green-100 text-green-600',
    title: 'Coordinate pickups',
    text: 'Volunteers claim donations, mark them picked up and delivered, and everyone gets notified in real time.',
  },
  {
    icon: 'fa-warehouse',
    color: 'bg-blue-100 text-blue-500',
    title: 'Manage food bank stock',
    text: 'Food banks track inventory, see low-stock and expiring items, and follow incoming donations.',
  },
];

const Home: React.FC = () => {
  const [demo, setDemo] = useState<DemoInfo | null>(null);

  useEffect(() => {
    api.get<DemoInfo>('/demo')
      .then((res) => setDemo(res.data))
      .catch(() => setDemo(null));
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 font-sans">
      <header className="bg-white shadow-sm fixed top-0 left-0 right-0 z-50">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <Link to="/" className="flex items-center">
            <h1 className="text-2xl font-bold text-orange-500">MealMate</h1>
          </Link>
          <nav className="flex items-center space-x-3 sm:space-x-6">
            <Link to="/login" className="inline-flex items-center px-4 py-2 text-sm font-medium rounded-md text-white bg-orange-500 hover:bg-orange-600">
              Log in
            </Link>
            <Link to="/register" className="inline-flex items-center px-4 py-2 text-sm font-medium rounded-md text-white bg-green-600 hover:bg-green-700">
              Register
            </Link>
          </nav>
        </div>
      </header>

      <main className="pt-16">
        <section className="relative h-[560px] bg-gradient-to-r from-gray-900 to-gray-800">
          <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: "url('/assets/images/hero-image.jpg')" }}></div>
          <div className="absolute inset-0 bg-black/50"></div>
          <div className="relative h-full container mx-auto px-4 sm:px-6 lg:px-8 flex items-center z-10">
            <div className="max-w-2xl">
              <h2 className="text-4xl sm:text-5xl font-bold text-white leading-tight mb-6">Connect. Donate. Nourish.</h2>
              <p className="text-lg sm:text-xl text-white/90 mb-8">
                MealMate connects food donors with volunteers and food banks so surplus food reaches people who need it.
              </p>
              <div className="flex flex-wrap gap-4">
                <Link to="/register" className="inline-flex items-center px-6 py-3 text-base font-medium rounded-md text-white bg-orange-500 hover:bg-orange-600">
                  Register as a donor
                </Link>
                <Link to="/register" className="inline-flex items-center px-6 py-3 text-base font-medium rounded-md text-white bg-green-600 hover:bg-green-700">
                  Join as a volunteer
                </Link>
              </div>
            </div>
          </div>
        </section>

        {demo?.enabled && demo.accounts && (
          <section className="py-12 bg-orange-50 border-b border-orange-100">
            <div className="container mx-auto px-4 sm:px-6 lg:px-8">
              <h2 className="text-2xl font-bold text-gray-800 mb-2">Try the demo</h2>
              <p className="text-gray-600 mb-6">
                Log in with any of these sample accounts (password <code className="px-1 bg-white rounded">{demo.password}</code>).
                Demo data is shared and may be reset.
              </p>
              <div className="grid sm:grid-cols-3 gap-4">
                {demo.accounts.map((a) => (
                  <div key={a.email} className="bg-white rounded-lg shadow-sm p-4">
                    <p className="text-sm font-semibold text-gray-800 capitalize">{a.role === 'foodbank' ? 'Food bank' : a.role}</p>
                    <p className="text-sm text-gray-600 break-all">{a.email}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        <section className="py-16 sm:py-20 bg-white">
          <div className="container mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-12 sm:mb-16">
              <h2 className="text-3xl font-bold text-gray-800 mb-4">How it works</h2>
              <p className="text-lg text-gray-600 max-w-3xl mx-auto">
                Donors, volunteers, food banks and admins each get their own dashboard.
              </p>
            </div>
            <div className="grid md:grid-cols-3 gap-8">
              {features.map((f) => (
                <div key={f.title} className="bg-white rounded-lg shadow-md p-8 transition-all hover:shadow-lg">
                  <div className={`w-16 h-16 rounded-full flex items-center justify-center mb-6 ${f.color}`}>
                    <i className={`fas ${f.icon} text-2xl`} aria-hidden="true"></i>
                  </div>
                  <h3 className="text-xl font-semibold text-gray-800 mb-3">{f.title}</h3>
                  <p className="text-gray-600">{f.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="py-16 sm:py-20 bg-orange-500">
          <div className="container mx-auto px-4 sm:px-6 lg:px-8 text-center">
            <h2 className="text-3xl font-bold text-white mb-6">Ready to make a difference?</h2>
            <div className="flex flex-wrap justify-center gap-4">
              <Link to="/register" className="inline-flex items-center px-6 py-3 border-2 border-white text-base font-medium rounded-md text-orange-500 bg-white hover:bg-orange-50">
                Get started
              </Link>
              <a href={REPO_URL} target="_blank" rel="noreferrer" className="inline-flex items-center px-6 py-3 border-2 border-white text-base font-medium rounded-md text-white hover:bg-white/10">
                <i className="fab fa-github mr-2" aria-hidden="true"></i>
                View source
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-gray-800 text-white py-8">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="text-gray-400 text-sm">MealMate is open source under the MIT License.</p>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="text-gray-400 hover:text-white text-sm">
            <i className="fab fa-github mr-1" aria-hidden="true"></i> GitHub
          </a>
        </div>
      </footer>
    </div>
  );
};

export default Home;
