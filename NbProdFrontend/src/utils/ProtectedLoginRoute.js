"use client";
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/app/allutils/store/authStore';

const ProtectedLoginRoute = ({ children }) => {
  const router = useRouter();
  const { token, user, isSuperAdmin, role } = useAuthStore();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // If user is already logged in, redirect based on role
    if (token && user) {
      if (isSuperAdmin && role === 'super_admin') {
        router.replace('/super-admin/dashboard');
      } else if (role === 'partner_owner' || role === 'partner_admin') {
        router.replace('/partner/clients');
      } else {
        router.replace('/dashboard');
      }
    }
    setIsLoading(false);
  }, [token, user, isSuperAdmin, role, router]);

  // If user is not logged in, render the login page
  if (!token && !user) {
    return children;
  }

  if (isLoading) {
    return <div>Loading...</div>;
  }

  // Return null or a loading spinner while checking authentication
  return null;
};

export default ProtectedLoginRoute;