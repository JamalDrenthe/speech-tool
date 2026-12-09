import React, { useState, useRef } from 'react';
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  useMotionTemplate,
  useReducedMotion,
  type HTMLMotionProps,
} from 'framer-motion';
import { SPRING_GENTLE } from '../utils/motionPresets';

interface TiltCardProps extends Omit<HTMLMotionProps<'div'>, 'children'> {
  children: React.ReactNode;
  maxTilt?: number;
  scaleOnHover?: number;
  glareOpacity?: number;
  active?: boolean;
  perspective?: number;
  disabledTilt?: boolean;
  className?: string;
}

const TiltCard: React.FC<TiltCardProps> = ({
  children,
  maxTilt = 11,
  scaleOnHover = 1.028,
  glareOpacity = 0.24,
  active = false,
  perspective = 780,
  disabledTilt = false,
  className = '',
  onMouseMove,
  onMouseEnter,
  onMouseLeave,
  style,
  ...rest
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const prefersReducedMotion = useReducedMotion();
  const [isHovered, setIsHovered] = useState(false);

  const mouseX = useMotionValue(0.5);
  const mouseY = useMotionValue(0.5);

  const smoothX = useSpring(mouseX, { stiffness: 280, damping: 24, mass: 0.55 });
  const smoothY = useSpring(mouseY, { stiffness: 280, damping: 24, mass: 0.55 });

  const tiltDisabled = Boolean(prefersReducedMotion || disabledTilt);

  const rotateX = useTransform(smoothY, [0, 1], tiltDisabled ? [0, 0] : [maxTilt, -maxTilt]);
  const rotateY = useTransform(smoothX, [0, 1], tiltDisabled ? [0, 0] : [-maxTilt, maxTilt]);

  const glareX = useTransform(smoothX, [0, 1], ['0%', '100%']);
  const glareY = useTransform(smoothY, [0, 1], ['0%', '100%']);
  const glareBackground = useMotionTemplate`radial-gradient(circle at ${glareX} ${glareY}, var(--card-glare) 0%, transparent 64%)`;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!tiltDisabled && cardRef.current) {
      const rect = cardRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        mouseX.set(nx);
        mouseY.set(ny);
      }
    }
    onMouseMove?.(e);
  };

  const handleMouseEnter = (e: React.MouseEvent<HTMLDivElement>) => {
    setIsHovered(true);
    onMouseEnter?.(e);
  };

  const handleMouseLeave = (e: React.MouseEvent<HTMLDivElement>) => {
    setIsHovered(false);
    mouseX.set(0.5);
    mouseY.set(0.5);
    onMouseLeave?.(e);
  };

  return (
    <motion.div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      whileHover={tiltDisabled ? undefined : { scale: scaleOnHover, y: -2 }}
      whileTap={tiltDisabled ? undefined : { scale: 0.985 }}
      transition={SPRING_GENTLE}
      style={{
        transformPerspective: perspective,
        rotateX,
        rotateY,
        transformStyle: 'preserve-3d',
        ...style,
      }}
      className={`card-3d-shell ${active ? 'card-3d-active' : ''} ${className}`}
      {...rest}
    >
      {/* Dynamic specular glare */}
      {!tiltDisabled && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] z-10"
          style={{ background: glareBackground }}
          animate={{ opacity: isHovered ? glareOpacity : 0 }}
          transition={{ duration: 0.18 }}
        />
      )}
      {children}
    </motion.div>
  );
};

export default TiltCard;
