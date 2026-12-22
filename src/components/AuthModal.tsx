import React from 'react';
import { User } from '../types';
import { UploadAuthModal } from './UploadAuthModal';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (user: User) => void;
  allowPublicCreatorAuth?: boolean;
  customSubtitle?: string;
}

// All app entry points share the same verified email / Google authentication flow.
// Administrator privileges are loaded from the database profile, never inferred from email.
export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onLoginSuccess,
}) => (
  <UploadAuthModal
    isOpen={isOpen}
    onClose={onClose}
    onLoginSuccess={onLoginSuccess}
    intent="signin"
  />
);
