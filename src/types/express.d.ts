declare global {
  namespace Express {
    interface UserIdentity {
      id: string;
    }

    interface Request {
      user?: UserIdentity;
    }
  }
}

export {};
