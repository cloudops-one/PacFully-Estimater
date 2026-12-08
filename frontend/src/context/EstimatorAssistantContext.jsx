import React, { createContext, useContext, useEffect, useRef, useState } from 'react';

const EstimatorAssistantContext = createContext(null);

export function EstimatorAssistantProvider({ children }) {
  const [activeAssistant, setActiveAssistant] = useState(null);
  return (
    <EstimatorAssistantContext.Provider value={{ activeAssistant, setActiveAssistant }}>
      {children}
    </EstimatorAssistantContext.Provider>
  );
}

export function useEstimatorAssistant() {
  const context = useContext(EstimatorAssistantContext);
  if (!context) throw new Error('EstimatorAssistantProvider is missing');
  return context.activeAssistant?.propsRef.current || null;
}

export function useRegisterEstimatorAssistant(props, dependencies) {
  const context = useContext(EstimatorAssistantContext);
  if (!context) throw new Error('EstimatorAssistantProvider is missing');

  const owner = useRef(Symbol('estimator-assistant-page'));
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    const currentOwner = owner.current;
    context.setActiveAssistant({ owner: currentOwner, propsRef, revision: 0 });
    return () => {
      context.setActiveAssistant(current => current?.owner === currentOwner ? null : current);
    };
  }, [context.setActiveAssistant]);

  useEffect(() => {
    const currentOwner = owner.current;
    context.setActiveAssistant(current => current?.owner === currentOwner
      ? { ...current, revision: current.revision + 1 }
      : current);
  }, [context.setActiveAssistant, ...dependencies]);
}
