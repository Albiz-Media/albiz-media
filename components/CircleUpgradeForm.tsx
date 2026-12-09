import { useCircleRequest } from '@/app/components/UpgradeUnlessPending';
import React, { useState, useEffect, useRef } from 'react';
import { X, Check, AlertCircle, User, Building, Briefcase, MapPin, Globe, Linkedin, FileText, ChevronDown, Plus, Trash2, Search } from 'lucide-react';
import { Country, State, City } from 'country-state-city';
import {
  CircleUpgradeFormData,
  AccountType,
  CompanyRegistrationType,
  FormErrors,
  CircleUpgradeFormProps,
  COMPANY_REGISTRATION_TYPES,
  RegistrationEntry
} from '@/types/circle-upgrade';
import FileUpload from './FileUpload';

const COUNTRY_OPTIONS = Country.getAllCountries().map(c => ({ value: c.isoCode, label: c.name }));

const getRegistrationTypes = (accountType: 'company' | 'individual' | undefined, countryCode: string | undefined): { value: CompanyRegistrationType; label: string }[] => {
  const isIndividual = accountType === 'individual';
  const code = countryCode?.toUpperCase();

  if (isIndividual) {
    if (code === 'IN') {
      return [
        { value: 'AADHAAR', label: 'Aadhaar Card' },
        { value: 'PAN', label: 'Personal PAN Card' },
        { value: 'PASSPORT', label: 'Passport' },
        { value: 'DRIVING_LICENSE', label: 'Driving License' },
      ];
    }
    // Default/Other countries for individual
    return [
      { value: 'PASSPORT', label: 'Passport' },
      { value: 'DRIVING_LICENSE', label: 'National ID / Driver\'s License' },
      { value: 'AADHAAR', label: 'National Identity Document' },
      { value: 'PAN', label: 'Tax Identification Card' },
    ];
  }

  // Company account types
  if (code === 'IN') {
    return [
      { value: 'GST', label: 'GST Registration' },
      { value: 'CERTIFICATE_OF_INCORPORATION', label: 'Certificate of Incorporation' },
      { value: 'PAN', label: 'Company PAN' },
      { value: 'MSME', label: 'MSME Registration' },
    ];
  }
  if (code === 'US') {
    return [
      { value: 'PAN', label: 'Employer Identification Number (EIN)' },
      { value: 'CERTIFICATE_OF_INCORPORATION', label: 'Certificate of Incorporation / Articles' },
      { value: 'GST', label: 'State Tax Registration' },
      { value: 'MSME', label: 'Business License / Permit' },
    ];
  }
  if (code === 'GB') {
    return [
      { value: 'GST', label: 'VAT Registration' },
      { value: 'CERTIFICATE_OF_INCORPORATION', label: 'Certificate of Incorporation (Companies House)' },
      { value: 'PAN', label: 'Unique Taxpayer Reference (UTR)' },
      { value: 'MSME', label: 'Partnership or Sole Trader Registration' },
    ];
  }
  // Default/Other countries
  return [
    { value: 'CERTIFICATE_OF_INCORPORATION', label: 'Certificate of Incorporation / Business Registration' },
    { value: 'GST', label: 'Tax Registration Certificate / VAT / GST' },
    { value: 'PAN', label: 'Company Tax ID / Corporate Registration Number' },
    { value: 'MSME', label: 'Local Business License / MSME Certificate' },
  ];
};

// Custom Dropdown Component
function CustomDropdown({
  value,
  onChange,
  options,
  placeholder,
  error,
  disabled = false,
  isSearchable = false
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder: string;
  error?: string;
  disabled?: boolean;
  isSearchable?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const selectedOption = options.find(opt => opt.value === value);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredOptions = isSearchable
    ? options.filter(opt => opt.label.toLowerCase().includes(searchQuery.toLowerCase()))
    : options;

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => {
          if (!disabled) {
            setIsOpen(!isOpen);
            setSearchQuery('');
          }
        }}
        disabled={disabled}
        className={`w-full px-3 py-2 bg-surface-raised rounded-lg border text-sm outline-none transition-all flex items-center justify-between ${error ? 'border-accent' : 'border-border focus:border-accent/40 focus:bg-background'
          } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
      >
        <span className={selectedOption ? 'text-foreground' : 'text-muted'} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '85%' }}>
          {selectedOption?.label || placeholder}
        </span>
        <ChevronDown className={`w-4 h-4 text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && !disabled && (
        <div className="absolute z-50 w-full mt-1 bg-background border border-border rounded-lg shadow-lg overflow-hidden">
          {isSearchable && (
            <div className="p-2 border-b border-border sticky top-0 bg-background z-10">
              <div className="relative">
                <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search..."
                  className="w-full pl-9 pr-3 py-1.5 text-sm rounded-md bg-surface-raised border border-border outline-none focus:border-[#a3a3a3]"
                  autoFocus
                  onClick={(e) => e.stopPropagation()}
                />
              </div>
            </div>
          )}
          <div className="max-h-[40dvh] overflow-y-auto overscroll-contain sm:max-h-60">
            {filteredOptions.length > 0 ? (
              filteredOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    onChange(option.value);
                    setIsOpen(false);
                    setSearchQuery('');
                  }}
                  className={`w-full min-h-11 px-3 py-2 text-left text-sm hover:bg-surface-raised transition-colors ${option.value === value ? 'bg-accent/10 text-accent font-medium' : 'text-foreground'
                    }`}
                >
                  {option.label}
                </button>
              ))
            ) : (
              <div className="px-3 py-4 text-center text-sm text-muted">
                No results found
              </div>
            )}
          </div>
        </div>
      )}

      {error && (
        <p className="text-xs text-accent mt-1 flex items-center gap-1">
          <AlertCircle className="w-3 h-3" />
          {error}
        </p>
      )}
    </div>
  );
}

type FormProps = CircleUpgradeFormProps & { onClose?: () => void };

/** Wherever it is opened from, a member who has already applied is told so instead. */
export default function CircleUpgradeForm(props: FormProps) {
  const request = useCircleRequest();
  if (request !== "pending") return <CircleUpgradeFields {...props} />;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={props.onClose} />
      <div role="dialog" aria-label="Circle request under review" className="relative w-full max-w-sm rounded-2xl bg-background p-6 text-center shadow-xl">
        <h2 className="text-lg font-bold text-foreground mb-2">Circle request under review</h2>
        <p className="text-sm text-muted mb-5">You have already applied. We&apos;ll notify you once it has been reviewed.</p>
        <button type="button" onClick={props.onClose} className="px-5 py-2 rounded-full bg-accent-strong text-white text-sm font-medium">Got it</button>
      </div>
    </div>
  );
}

function CircleUpgradeFields({ onSubmit, loading = false, onClose, initialData }: FormProps) {
  // Helper to find country ISO code from name
  const getCountryCode = (name: string) => {
    if (!name) return "";
    // If it's already a code (2 chars), return it
    if (name.length === 2 && Country.getCountryByCode(name.toUpperCase())) return name.toUpperCase();
    return Country.getAllCountries().find(c => c.name.toLowerCase() === name.toLowerCase())?.isoCode || "";
  };

  const [formData, setFormData] = useState<Partial<CircleUpgradeFormData>>({
    fullName: initialData?.fullName || "",
    professionalTitle: initialData?.professionalTitle || "",
    company: initialData?.company || "",
    city: initialData?.city || "",
    district: initialData?.district || "",
    country: getCountryCode(initialData?.country || ""),
    pincode: initialData?.pincode || "",
    website: initialData?.website || "",
    linkedin: initialData?.linkedin || "",
    bio: initialData?.bio || "",
    reason: "",
    verification: {
      accountType: "company" as AccountType,
      registrations: [
        {
          registrationType: undefined as any,
          registrationNumber: "",
          verificationDocuments: []
        }
      ]
    } as any
  });

  const [errors, setErrors] = useState<FormErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submissionError, setSubmissionError] = useState<string | null>(null);

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {};

    // Basic info validation
    if (!formData.fullName?.trim()) {
      newErrors.fullName = 'Full name is required';
    }
    if (!formData.professionalTitle?.trim()) {
      newErrors.professionalTitle = 'Professional title is required';
    }
    if (formData.verification?.accountType === 'company' && !formData.company?.trim()) {
      newErrors.company = 'Company is required';
    }
    if (!formData.city?.trim()) {
      newErrors.city = 'City is required';
    }
    if (!formData.reason?.trim()) {
      newErrors.reason = 'Reason for joining Circle is required';
    }

    // Optional field validation
    const urlRegex = /^(https?:\/\/)?([\da-z\.-]+)\.([a-z\.]{2,6})([\/\w \.-]*)*\/?$/;
    if (formData.website?.trim()) {
      if (!urlRegex.test(formData.website.trim())) {
        newErrors.website = 'Invalid website format. Please enter a valid URL (e.g., https://example.com)';
      }
    }
    if (formData.linkedin?.trim()) {
      if (!formData.linkedin.trim().includes('linkedin.com')) {
        newErrors.linkedin = 'Invalid LinkedIn URL. Please enter a valid LinkedIn profile URL (e.g., https://linkedin.com/in/your-profile)';
      }
    }

    // Verification validation (company only)
    const verification = formData.verification!;

    if (!verification.registrations || verification.registrations.length === 0) {
      newErrors.documents = 'At least one registration entry is required';
    } else {
      verification.registrations.forEach((reg, idx) => {
        if (!reg.registrationType) {
          newErrors[`registrationType_${idx}`] = 'Please select a registration type';
        }
        const regNumError = validateRegistrationNumber(reg.registrationType, reg.registrationNumber);
        if (regNumError) {
          newErrors[`registrationNumber_${idx}`] = regNumError;
        }
        if (!reg.verificationDocuments || reg.verificationDocuments.length === 0) {
          newErrors[`documents_${idx}`] = 'At least one verification document is required';
        }
      });
    }

    setErrors(newErrors);
    setTouched({
      fullName: true,
      professionalTitle: true,
      company: true,
      city: true,
      website: true,
      linkedin: true,
      reason: true,
      registrationType: true,
      registrationNumber: true,
      documents: true
    });

    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Clear previous submission error
    setSubmissionError(null);

    if (!validateForm()) {
      return;
    }

    try {
      // Create FormData for API submission
      const submitData = new FormData();

      // Add basic fields
      submitData.append('fullName', formData.fullName!);
      submitData.append('professionalTitle', formData.professionalTitle!);
      if (formData.company) submitData.append('company', formData.company);
      submitData.append('city', formData.city!);
      if (formData.district) submitData.append('district', formData.district);
      if (formData.country) {
        // Find the country name based on the isoCode to save it as the full name instead of iso code
        const countryName = Country.getCountryByCode(formData.country)?.name || formData.country;
        submitData.append('country', countryName);
      }
      if (formData.pincode) submitData.append('pincode', formData.pincode);
      submitData.append('reason', formData.reason!);

      // Add optional fields
      if (formData.website) submitData.append('website', formData.website);
      if (formData.linkedin) submitData.append('linkedin', formData.linkedin);
      if (formData.bio) submitData.append('bio', formData.bio);

      // Add verification fields for each registration entry
      const verification = formData.verification!;
      submitData.append('accountType', verification.accountType);
      verification.registrations.forEach((reg, regIndex) => {
        submitData.append(`registrationType[${regIndex}]`, reg.registrationType!);
        submitData.append(`registrationNumber[${regIndex}]`, reg.registrationNumber!);

        // Add multiple documents for this registration
        reg.verificationDocuments.forEach((file: File, docIndex: number) => {
          submitData.append(`verificationDocuments[${regIndex}][${docIndex}]`, file);
        });
      });

      await onSubmit(submitData);
    } catch (error: any) {
      console.error('Form submission error:', error);

      // Handle different types of errors
      let errorMessage = 'Failed to submit Circle upgrade request. Please try again.';

      if (error?.message) {
        errorMessage = error.message;
      } else if (typeof error === 'string') {
        errorMessage = error;
      } else if (error?.response?.data?.message) {
        errorMessage = error.response.data.message;
      } else if (error?.data?.message) {
        errorMessage = error.data.message;
      }

      // Handle field-specific errors from API
      if (error?.fieldErrors || error?.data?.fieldErrors) {
        const fieldErrors = error.fieldErrors || error.data.fieldErrors;
        setErrors(fieldErrors);
        setSubmissionError(errorMessage);
        return;
      }

      setSubmissionError(errorMessage);
    }
  };

  const handleInputChange = (field: keyof CircleUpgradeFormData, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    setTouched(prev => ({ ...prev, [field]: true }));

    // Clear errors when user makes changes
    if (errors[field as keyof FormErrors]) {
      setErrors(prev => ({ ...prev, [field]: undefined }));
    }
    if (submissionError) {
      setSubmissionError(null);
    }
  };

  // Registration number format validators by type
  const getRegistrationValidator = (type: CompanyRegistrationType | undefined) => {
    switch (type) {
      case 'GST':
        return {
          regex: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/,
          message: 'Invalid GST number. Format: 22AAAAA0000A1Z5 (15 characters)'
        };
      case 'PAN':
        return {
          regex: /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/,
          message: 'Invalid PAN number. Format: AAAAA0000A (10 characters)'
        };
      case 'CERTIFICATE_OF_INCORPORATION':
        return {
          regex: /^[UL][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/,
          message: 'Invalid CIN. Format: U12345DL2014PTC123456 (21 characters)'
        };
      case 'MSME':
        return {
          regex: /^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$/,
          message: 'Invalid Udyam number. Format: UDYAM-XX-00-0000000'
        };
      case 'AADHAAR':
        return {
          regex: /^[2-9]{1}[0-9]{11}$/,
          message: 'Invalid Aadhaar number. Format: 12 digits starting with a digit 2-9'
        };
      case 'PASSPORT':
        return {
          regex: /^[A-Z][0-9]{7}$/,
          message: 'Invalid Passport number. Format: 1 letter followed by 7 digits'
        };
      case 'DRIVING_LICENSE':
        return {
          regex: /^[A-Z]{2}[0-9]{2}[0-9]{11}$/,
          message: 'Invalid Driving License format. Format: XX0000000000000 (15 characters)'
        };
      default:
        return null;
    }
  };

  const validateRegistrationNumber = (type: CompanyRegistrationType | undefined, value: string): string | undefined => {
    if (!value?.trim()) return 'Registration number is required';
    if (formData.country === 'IN') {
      const validator = getRegistrationValidator(type);
      if (validator && !validator.regex.test(value.trim().toUpperCase())) {
        return validator.message;
      }
    }
    return undefined;
  };

  const handleVerificationChange = (regIndex: number, field: string, value: any) => {
    setFormData(prev => ({
      ...prev,
      verification: {
        ...prev.verification!,
        registrations: prev.verification!.registrations.map((reg, idx) =>
          idx === regIndex ? { ...reg, [field]: value } : reg
        )
      }
    }));

    // Clear errors when user makes changes
    const errorField = field === 'verificationDocuments' ? `documents_${regIndex}` : `${field}_${regIndex}`;
    if (errors[errorField as keyof FormErrors]) {
      setErrors(prev => ({ ...prev, [errorField]: undefined }));
    }
    if (submissionError) {
      setSubmissionError(null);
    }
  };

  const addRegistrationEntry = () => {
    setFormData(prev => ({
      ...prev,
      verification: {
        ...prev.verification!,
        registrations: [
          ...prev.verification!.registrations,
          {
            registrationType: undefined as any,
            registrationNumber: '',
            verificationDocuments: []
          }
        ]
      }
    }));
  };

  const removeRegistrationEntry = (regIndex: number) => {
    setFormData(prev => ({
      ...prev,
      verification: {
        ...prev.verification!,
        registrations: prev.verification!.registrations.filter((_, idx) => idx !== regIndex)
      }
    }));
  };

  const hasFieldError = (field: string): boolean => {
    return !!(errors[field as keyof FormErrors]);
  };

  const isFormValid = () => {
    const verification = formData.verification!;

    // Check basic fields
    if (!formData.fullName?.trim() || !formData.professionalTitle?.trim() ||
      !formData.city?.trim() || !formData.reason?.trim()) {
      return false;
    }

    if (verification.accountType === 'company' && !formData.company?.trim()) {
      return false;
    }

    // Check company verification fields - at least one valid registration entry
    if (!verification.registrations || verification.registrations.length === 0) {
      return false;
    }

    return verification.registrations.some(reg =>
      reg.registrationType &&
      reg.registrationNumber?.trim() &&
      reg.verificationDocuments &&
      reg.verificationDocuments.length > 0
    );
  };

  const verification = formData.verification!;

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div className="relative bg-background w-full max-w-2xl max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl sm:rounded-2xl shadow-2xl sm:max-h-[90dvh]">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-background border-b border-border px-4 py-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-foreground">Upgrade to Circle</h2>
            <p className="text-sm text-muted">Join our exclusive community of professionals</p>
          </div>
          <button
            onClick={onClose || (() => window.history.back())}
            className="min-h-11 min-w-11 flex-shrink-0 flex items-center justify-center p-2 hover:bg-card rounded-lg transition-colors"
            disabled={loading}
          >
            <X className="w-5 h-5 text-muted" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-4 space-y-6 sm:p-6">
          {/* Account Type Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-muted-strong">
              Account Type *
            </label>
            <div className="flex gap-2 p-1 bg-surface-raised rounded-xl border border-border">
              <button
                type="button"
                onClick={() => {
                  setFormData(prev => ({
                    ...prev,
                    verification: {
                      ...prev.verification!,
                      accountType: 'company',
                      registrations: [
                        {
                          registrationType: undefined as any,
                          registrationNumber: '',
                          verificationDocuments: []
                        }
                      ]
                    }
                  }));
                }}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-all ${verification.accountType === 'company'
                  ? 'bg-accent-strong text-white shadow-sm'
                  : 'text-muted-strong hover:bg-[#eaeaea]/50'
                  }`}
              >
                Company Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormData(prev => ({
                    ...prev,
                    verification: {
                      ...prev.verification!,
                      accountType: 'individual',
                      registrations: [
                        {
                          registrationType: undefined as any,
                          registrationNumber: '',
                          verificationDocuments: []
                        }
                      ]
                    }
                  }));
                }}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-all ${verification.accountType === 'individual'
                  ? 'bg-accent-strong text-white shadow-sm'
                  : 'text-muted-strong hover:bg-[#eaeaea]/50'
                  }`}
              >
                Individual Account
              </button>
            </div>
          </div>

          {/* Basic Information Section */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-foreground flex items-center gap-2">
              <User className="w-5 h-5" />
              Basic Information
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-muted-strong mb-1.5">
                  Full Name *
                </label>
                <input
                  type="text"
                  value={formData.fullName}
                  onChange={(e) => handleInputChange('fullName', e.target.value)}
                  className={`w-full px-3 py-2 rounded-lg border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all ${errors.fullName ? 'border-accent' : 'border-border'
                    }`}
                  placeholder="John Doe"
                  disabled={loading}
                />
                {errors.fullName && (
                  <p className="text-xs text-accent mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" />
                    {errors.fullName}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-strong mb-1.5">
                  Professional Title *
                </label>
                <input
                  type="text"
                  value={formData.professionalTitle}
                  onChange={(e) => handleInputChange('professionalTitle', e.target.value)}
                  className={`w-full px-3 py-2 rounded-lg border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all ${errors.professionalTitle ? 'border-accent' : 'border-border'
                    }`}
                  placeholder="Software Engineer"
                  disabled={loading}
                />
                {errors.professionalTitle && (
                  <p className="text-xs text-accent mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" />
                    {errors.professionalTitle}
                  </p>
                )}
              </div>
            </div>

            {verification.accountType === 'company' ? (
              <div>
                <label className="text-xs text-muted mb-1.5 block">
                  Company *
                </label>
                <input
                  type="text"
                  value={formData.company}
                  onChange={(e) => handleInputChange('company', e.target.value)}
                  className={`w-full px-3 py-2 bg-surface-raised rounded-lg border text-sm outline-none focus:border-accent/40 focus:bg-background transition-colors text-foreground placeholder:text-muted ${errors.company ? 'border-accent' : 'border-border'
                    }`}
                  placeholder="Acme Inc."
                  disabled={loading}
                  required
                />
                {errors.company && (
                  <p className="text-xs text-accent mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" />
                    {errors.company}
                  </p>
                )}
              </div>
            ) : (
              <div>
                <label className="text-xs text-muted mb-1.5 block">
                  Company / Institution (Optional)
                </label>
                <input
                  type="text"
                  value={formData.company}
                  onChange={(e) => handleInputChange('company', e.target.value)}
                  className="w-full px-3 py-2 bg-surface-raised rounded-lg border border-border text-sm outline-none focus:border-accent/40 focus:bg-background transition-colors text-foreground placeholder:text-muted"
                  placeholder="e.g. Self-employed, University, Acme Inc."
                  disabled={loading}
                />
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-muted mb-1.5 block">
                  Country *
                </label>
                <CustomDropdown
                  value={formData.country || ''}
                  onChange={(val) => {
                    setFormData(prev => ({
                      ...prev,
                      country: val,
                      district: '',
                      city: '',
                      verification: prev.verification ? {
                        ...prev.verification,
                        registrations: prev.verification.registrations.map(reg => ({
                          ...reg,
                          registrationType: undefined as any,
                          registrationNumber: ''
                        }))
                      } : prev.verification
                    }));
                    setTouched(prev => ({
                      ...prev,
                      country: true,
                      district: true,
                      city: true
                    }));
                  }}
                  options={COUNTRY_OPTIONS}
                  placeholder="Select Country"
                  disabled={loading}
                  isSearchable
                />
              </div>

              {(() => {
                const selectedStateCode = formData.country && formData.district
                  ? State.getStatesOfCountry(formData.country).find(s => s.name === formData.district)?.isoCode
                  : '';

                return (
                  <>
                    <div>
                      <label className="text-xs text-muted mb-1.5 block">
                        District/State *
                      </label>
                      <CustomDropdown
                        value={formData.district || ''}
                        onChange={(val) => {
                          handleInputChange('district', val);
                          handleInputChange('city', ''); // Reset city when district changes
                        }}
                        options={formData.country ? State.getStatesOfCountry(formData.country as string).map(s => ({ value: s.name, label: s.name })) : []}
                        placeholder={formData.country ? "Select District/State" : "Select Country first"}
                        disabled={loading || !formData.country || State.getStatesOfCountry(formData.country as string).length === 0}
                        isSearchable
                      />
                    </div>

                    <div>
                      <label className="text-xs text-muted mb-1.5 block">
                        City *
                      </label>
                      <CustomDropdown
                        value={formData.city || ''}
                        onChange={(val) => handleInputChange('city', val)}
                        options={(formData.country && selectedStateCode) ? City.getCitiesOfState(formData.country as string, selectedStateCode as string).map(c => ({ value: c.name, label: c.name })) : []}
                        placeholder={selectedStateCode ? "Select City" : "Select District/State first"}
                        disabled={loading || !selectedStateCode || City.getCitiesOfState(formData.country as string, selectedStateCode as string).length === 0}
                        isSearchable
                        error={errors.city as string}
                      />
                    </div>
                  </>
                );
              })()}



              <div>
                <label className="block text-xs font-medium text-muted-strong mb-1.5">
                  Pincode (Optional)
                </label>
                <input
                  type="text"
                  value={formData.pincode}
                  onChange={(e) => handleInputChange('pincode', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all"
                  placeholder="123456"
                  disabled={loading}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-strong mb-1.5">
                Website (Optional)
              </label>
              <div className="relative">
                <Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
                <input
                  type="url"
                  value={formData.website}
                  onChange={(e) => handleInputChange('website', e.target.value)}
                  onBlur={() => {
                    const urlRegex = /^(https?:\/\/)?([\da-z\.-]+)\.([a-z\.]{2,6})([\/\w \.-]*)*\/?$/;
                    if (formData.website?.trim() && !urlRegex.test(formData.website.trim())) {
                      setErrors(prev => ({ ...prev, website: 'Invalid website format. Please enter a valid URL (e.g., https://example.com)' }));
                    }
                  }}
                  className={`w-full pl-10 pr-3 py-2 rounded-lg border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all ${errors.website ? 'border-accent' : 'border-border'
                    }`}
                  placeholder="https://johndoe.com"
                  disabled={loading}
                />
              </div>
              {errors.website && (
                <p className="text-xs text-accent mt-1 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" />
                  {errors.website}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-strong mb-1.5">
                LinkedIn (Optional)
              </label>
              <div className="relative">
                <Linkedin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
                <input
                  type="url"
                  value={formData.linkedin}
                  onChange={(e) => handleInputChange('linkedin', e.target.value)}
                  onBlur={() => {
                    if (formData.linkedin?.trim() && !formData.linkedin.trim().includes('linkedin.com')) {
                      setErrors(prev => ({ ...prev, linkedin: 'Invalid LinkedIn URL. Please enter a valid LinkedIn profile URL (e.g., https://linkedin.com/in/your-profile)' }));
                    }
                  }}
                  className={`w-full pl-10 pr-3 py-2 rounded-lg border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all ${errors.linkedin ? 'border-accent' : 'border-border'
                    }`}
                  placeholder="https://linkedin.com/in/johndoe"
                  disabled={loading}
                />
              </div>
              {errors.linkedin && (
                <p className="text-xs text-accent mt-1 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" />
                  {errors.linkedin}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-strong mb-1.5">
                Bio
              </label>
              <textarea
                value={formData.bio}
                onChange={(e) => handleInputChange('bio', e.target.value)}
                rows={3}
                className="w-full px-3 py-2 rounded-lg border border-border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all resize-none"
                placeholder="Tell us about yourself and your professional background..."
                disabled={loading}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-strong mb-1.5">
                Why do you want to join Circle? *
              </label>
              <textarea
                value={formData.reason}
                onChange={(e) => handleInputChange('reason', e.target.value)}
                rows={3}
                className={`w-full px-3 py-2 rounded-lg border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all resize-none ${errors.reason ? 'border-accent' : 'border-border'
                  }`}
                placeholder="Share your motivation for joining our professional community..."
                disabled={loading}
              />
              {errors.reason && (
                <p className="text-xs text-accent mt-1 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" />
                  {errors.reason}
                </p>
              )}
            </div>
          </div>

          {/* Verification Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-foreground flex items-center gap-2">
                <FileText className="w-5 h-5" />
                {verification.accountType === 'company' ? 'Company' : 'Individual'} Verification Documents
              </h3>
              <button
                type="button"
                onClick={addRegistrationEntry}
                disabled={loading}
                className="px-3 py-1.5 rounded-lg border border-border text-xs font-medium text-muted-strong hover:bg-surface-raised transition-colors flex items-center gap-1 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Documents
              </button>
            </div>

            {verification.registrations.map((reg, regIndex) => (
              <div key={regIndex} className="space-y-4 p-4 rounded-xl border border-border bg-surface-raised">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-medium text-foreground">Document {regIndex + 1}</h4>
                  {verification.registrations.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeRegistrationEntry(regIndex)}
                      disabled={loading}
                      className="p-1.5 hover:bg-border rounded-lg transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4 text-muted" />
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-muted-strong mb-1.5">
                    Registration Type *
                  </label>
                  <CustomDropdown
                    value={reg.registrationType || ''}
                    onChange={(value) => handleVerificationChange(regIndex, 'registrationType', value as CompanyRegistrationType)}
                    options={getRegistrationTypes(formData.verification?.accountType, formData.country)}
                    placeholder="Select registration type"
                    error={errors[`registrationType_${regIndex}` as keyof FormErrors] as string}
                    disabled={loading}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-muted-strong mb-1.5">
                    Registration Number *
                  </label>
                  <input
                    type="text"
                    value={reg.registrationNumber || ''}
                    onChange={(e) => handleVerificationChange(regIndex, 'registrationNumber', e.target.value)}
                    onBlur={() => {
                      const err = validateRegistrationNumber(reg.registrationType, reg.registrationNumber);
                      if (err) {
                        setErrors(prev => ({ ...prev, [`registrationNumber_${regIndex}`]: err }));
                      }
                    }}
                    className={`w-full px-3 py-2 rounded-lg border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all ${errors[`registrationNumber_${regIndex}` as keyof FormErrors] ? 'border-accent' : 'border-border'
                      }`}
                    placeholder="Enter your registration number"
                    disabled={loading}
                  />
                  {errors[`registrationNumber_${regIndex}` as keyof FormErrors] && (
                    <p className="text-xs text-accent mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" />
                      {errors[`registrationNumber_${regIndex}` as keyof FormErrors]}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-muted-strong mb-1.5">
                    Upload Verification Documents *
                  </label>
                  <p className="text-xs text-muted mb-2">
                    Upload multiple documents for this registration
                  </p>
                  <FileUpload
                    files={reg.verificationDocuments || []}
                    onFilesChange={(files) => handleVerificationChange(regIndex, 'verificationDocuments', files)}
                    error={errors[`documents_${regIndex}` as keyof FormErrors] as string}
                    disabled={loading}
                  />
                </div>
              </div>
            ))}
          </div>


          {/* Submission Error */}
          {submissionError && (
            <div className="bg-accent/10 border border-accent/20 rounded-xl p-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-accent flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-accent mb-1">
                    Submission Error
                  </p>
                  <p className="text-sm text-accent">
                    {submissionError}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Submit Button */}
          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={onClose || (() => window.history.back())}
              className="flex-1 px-4 py-2.5 rounded-xl border border-border text-foreground font-medium hover:bg-surface-raised transition-colors"
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !isFormValid()}
              className="flex-1 px-4 py-2.5 rounded-xl bg-accent-strong text-white font-medium hover:bg-accent-strong-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-background border-t-transparent rounded-full animate-spin" />
                  Submitting...
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  Submit Application
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}