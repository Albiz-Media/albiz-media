"use client";

import { motion, AnimatePresence } from "framer-motion";
import { Camera, Image as ImageIcon, Eye, X } from "lucide-react";

interface AvatarOptionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  hasAvatar: boolean;
  onOptionSelect: (option: "view" | "camera" | "gallery") => void;
}

export default function AvatarOptionsModal({ isOpen, onClose, hasAvatar, onOptionSelect }: AvatarOptionsModalProps) {
  if (!isOpen) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-4 sm:p-0">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ y: "100%", opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
            className="relative w-full max-w-sm bg-background rounded-t-2xl md:rounded-2xl overflow-hidden shadow-2xl z-10"
          >
            <div className="px-5 py-4 border-b border-subtle flex items-center justify-between bg-background">
              <h3 className="text-[17px] font-bold text-foreground">Profile Picture</h3>
              <button
                onClick={onClose}
                className="w-8 h-8 flex items-center justify-center rounded-full bg-card hover:bg-card-hover text-muted-strong transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-2 bg-background">
              {hasAvatar && (
                <button
                  onClick={() => onOptionSelect("view")}
                  className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-card rounded-xl transition-colors text-left"
                >
                  <div className="w-10 h-10 rounded-full bg-card flex items-center justify-center flex-shrink-0">
                    <Eye className="w-5 h-5 text-foreground" />
                  </div>
                  <span className="text-[15px] font-medium text-foreground">View profile picture</span>
                </button>
              )}
              
              <button
                onClick={() => onOptionSelect("camera")}
                className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-card rounded-xl transition-colors text-left"
              >
                <div className="w-10 h-10 rounded-full bg-card flex items-center justify-center flex-shrink-0">
                  <Camera className="w-5 h-5 text-foreground" />
                </div>
                <span className="text-[15px] font-medium text-foreground">Take photo</span>
              </button>

              <button
                onClick={() => onOptionSelect("gallery")}
                className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-card rounded-xl transition-colors text-left"
              >
                <div className="w-10 h-10 rounded-full bg-card flex items-center justify-center flex-shrink-0">
                  <ImageIcon className="w-5 h-5 text-foreground" />
                </div>
                <span className="text-[15px] font-medium text-foreground">Choose from gallery</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
