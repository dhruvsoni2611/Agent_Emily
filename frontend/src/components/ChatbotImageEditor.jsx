import React, { useState, useRef, useEffect } from 'react';
import { 
  ImageIcon, 
  Upload, 
  Wand2, 
  Palette, 
  Edit3, 
  RotateCcw, 
  X, 
  CheckCircle,
  Loader2,
  Sparkles,
  Download,
  Send,
  Layout
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import ReactMarkdown from 'react-markdown';
import TemplateSelector from './TemplateSelector';

const API_BASE_URL = (() => {
  // Check for environment variable first
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL.replace(/\/+$/, '') // Remove all trailing slashes
  }
  
  // Fallback to production URL
  if (window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
    return 'https://agent-emily.onrender.com'
  }
  
  // Local development fallback
  return (import.meta.env.VITE_API_URL || 'https://agent-emily.onrender.com').replace(/\/$/, '')
})();

const ChatbotImageEditor = ({ 
  isOpen, 
  onClose, 
  postContent, 
  inputImageUrl, 
  onImageSaved,
  postId 
}) => {
  const [messages, setMessages] = useState([]);
  const [userInput, setUserInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [editedImageUrl, setEditedImageUrl] = useState(null);
  const [currentStep, setCurrentStep] = useState('initial');
  const [fullImageModal, setFullImageModal] = useState({ isOpen: false, imageUrl: '', title: '' });
  const [currentWorkingImageUrl, setCurrentWorkingImageUrl] = useState(null);
  const [showTemplateSelector, setShowTemplateSelector] = useState(false);
  
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      initializeChat();
      // Focus the input field when modal opens
      // Use longer delay to ensure main chat stops trying to focus first
      setTimeout(() => {
        if (isOpen && inputRef.current) {
          inputRef.current.focus();
        }
      }, 400);
    }
  }, [isOpen]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Update working image when edited image changes
  useEffect(() => {
    if (editedImageUrl && currentStep === 'preview') {
      setCurrentWorkingImageUrl(editedImageUrl);
    }
  }, [editedImageUrl, currentStep]);

  const getAuthToken = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token;
  };

  const initializeChat = () => {
    const initialMessage = {
      role: 'assistant',
      content: `Hey there! 👋 I'm excited to help you edit your image. Tap one of the buttons or type what you'd like me to do.`,
      timestamp: new Date().toISOString(),
      buttons: [
        { text: 'Add My Logo', value: 'add logo', type: 'action', icon: 'Palette' },
        { text: 'Use a Template', value: 'use template', type: 'action', icon: 'Layout' },
        { text: 'Give Instructions', value: 'manual instructions', type: 'action', icon: 'Edit3' }
      ]
    };
    
    setMessages([initialMessage]);
    setCurrentStep('initial');
    setEditedImageUrl(null);
    setCurrentWorkingImageUrl(inputImageUrl);
  };

  const addMessage = (role, content, imageUrl = null, buttons = null) => {
    const message = {
      role,
      content,
      timestamp: new Date().toISOString(),
      ...(imageUrl && { image_url: imageUrl }),
      ...(buttons && { buttons })
    };
    
    setMessages(prev => [...prev, message]);
  };

  const handleSendMessage = async () => {
    if (!userInput.trim() || isLoading) return;

    const input = userInput.trim();
    setUserInput('');
    
    // Add user message
    addMessage('user', input);
    
    setIsLoading(true);

    try {
      if (currentStep === 'initial') {
        await handleInitialInput(input);
      } else if (currentStep === 'continue_editing') {
        await handleContinueEditingInput(input);
      } else if (currentStep === 'template_mode') {
        await handleTemplateModeInput(input);
      } else if (currentStep === 'manual_mode') {
        await handleManualModeInput(input);
      } else if (currentStep === 'logo_mode') {
        await handleLogoModeInput(input);
      } else if (currentStep === 'logo_placement') {
        await handleLogoPlacement(input);
      } else if (currentStep === 'manual_input') {
        await handleManualInstructions(input);
      } else if (currentStep === 'preview') {
        await handlePreviewAction(input);
      } else if (currentStep === 'error_recovery') {
        await handleErrorRecovery(input);
      } else if (currentStep === 'manual_fallback') {
        await handleManualFallback(input);
      }
    } catch (error) {
      console.error('Error processing message:', error);
      addMessage('assistant', `❌ **Error**: ${error.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleInitialInput = async (input) => {
    const lowerInput = input.toLowerCase();

    if (lowerInput.includes('logo') || lowerInput.includes('add logo')) {
      await startAddLogo();
    } else if (lowerInput.includes('template') || lowerInput.includes('use template')) {
      await startTemplateSelection();
    } else if (lowerInput.includes('manual') || lowerInput.includes('instruction')) {
      await startManualInstructions();
    } else {
      addMessage('assistant', 'I\'m not quite sure what you\'d like to do! Could you pick one of these options?\n\n🎨 **Add Logo**\n📋 **Use Template**\n✏️ **Give Instructions**');
    }
  };

  const handleContinueEditingInput = async (input) => {
    // Same logic as initial input - allows users to choose any editing option
    await handleInitialInput(input);
  };

  const handleTemplateModeInput = async (input) => {
    const lowerInput = input.toLowerCase();

    if (lowerInput.includes('browse') || lowerInput.includes('templates')) {
      await startTemplateSelection();
    } else if (lowerInput.includes('upload') || lowerInput.includes('custom')) {
      // Handle custom template upload - for now just show template selector
      await startTemplateSelection();
    } else if (lowerInput.includes('back') || lowerInput.includes('main')) {
      continueEditing();
    } else {
      addMessage('assistant',
        'What would you like to do in template mode?',
        null,
        [
          { text: 'Browse Templates', value: 'browse_templates', type: 'action', icon: 'Layout' },
          { text: 'Upload Custom Template', value: 'upload_template', type: 'action', icon: 'Upload' },
          { text: 'Go Back to Main Options', value: 'back_to_main', type: 'action', icon: 'ArrowLeft' }
        ]
      );
    }
  };

  const handleManualModeInput = async (input) => {
    const lowerInput = input.toLowerCase();

    if (lowerInput.includes('start') || lowerInput.includes('give') || lowerInput.includes('instructions')) {
      await startManualInstructions();
    } else if (lowerInput.includes('back') || lowerInput.includes('main')) {
      continueEditing();
    } else {
      addMessage('assistant',
        'Ready for manual instructions! What would you like me to do with your image?',
        null,
        [
          { text: 'Give Instructions', value: 'start_manual', type: 'action', icon: 'Edit3' },
          { text: 'Go Back to Main Options', value: 'back_to_main', type: 'action', icon: 'ArrowLeft' }
        ]
      );
    }
  };

  const handleLogoModeInput = async (input) => {
    const lowerInput = input.toLowerCase();

    if (lowerInput.includes('choose') || lowerInput.includes('position')) {
      await startAddLogo();
    } else if (lowerInput.includes('custom') || lowerInput.includes('give') || lowerInput.includes('instructions')) {
      addMessage('assistant',
        'Tell me exactly where you want your logo placed. For example: "put it in the top right corner" or "center it on the image".'
      );
      setCurrentStep('logo_placement');
    } else if (lowerInput.includes('back') || lowerInput.includes('main')) {
      continueEditing();
    } else {
      addMessage('assistant',
        'How would you like to add your logo?',
        null,
        [
          { text: 'Choose Position', value: 'choose_position', type: 'action', icon: 'Target' },
          { text: 'Give Custom Instructions', value: 'custom_position', type: 'action', icon: 'Edit3' },
          { text: 'Go Back to Main Options', value: 'back_to_main', type: 'action', icon: 'ArrowLeft' }
        ]
      );
    }
  };

  const startTemplateSelection = async () => {
    addMessage('assistant', 'Great choice! Let me show you our beautiful template collection. You can choose from pre-made templates or upload your own custom design.');
    setShowTemplateSelector(true);
  };

  const handleTemplateSelect = (template) => {
    addMessage('assistant', `Perfect! I've selected the "${template.name}" template. Let me apply it to your content and create a beautiful design for you.`);
    setShowTemplateSelector(false);
    
    // Start the template application process
    applyTemplate(template);
  };

  const handleCustomUpload = (template) => {
    addMessage('assistant', `Excellent! I've uploaded your custom template "${template.name}". Let me apply it to your content now.`);
    setShowTemplateSelector(false);
    
    // Start the template application process
    applyTemplate(template);
  };

  const applyTemplate = async (template) => {
    try {
      setIsLoading(true);
      setCurrentStep('template_application');
      
      addMessage('assistant', '🎨 **Applying Template...**\n\nI\'m now analyzing your content and applying the template design. This will create a beautiful, professional-looking image that matches your content perfectly.');
      
      // Here you would integrate with the template editor API
      // For now, we'll simulate the process
      const authToken = await getAuthToken();
      
      // Create form data
      const formData = new FormData();
      formData.append('template_id', template.id);
      formData.append('content', postContent);
      if (inputImageUrl) {
        formData.append('image_url', inputImageUrl);
      }
      
      const response = await fetch(`${API_BASE_URL}/api/template-editor/apply-template`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${authToken}`
        },
        body: formData
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setEditedImageUrl(data.edited_image_url);
          setCurrentWorkingImageUrl(data.edited_image_url); // Update working image for continued editing
          setCurrentStep('preview');
          addMessage('assistant', '✨ **Template Applied Successfully!**\n\nYour content has been beautifully formatted using the template. Take a look at the result!\n\nWhat would you like to do next?', data.edited_image_url, [
            { text: 'Save This Image', value: 'save', type: 'action', icon: 'CheckCircle' },
            { text: 'Make More Changes', value: 'continue_editing', type: 'action', icon: 'Edit3' },
            { text: 'Start Over', value: 'restart', type: 'action', icon: 'RotateCcw' }
          ]);
        } else {
          throw new Error(data.message || 'Failed to apply template');
        }
      } else {
        throw new Error('Failed to apply template');
      }
    } catch (error) {
      console.error('Error applying template:', error);
      addMessage('assistant', `❌ **Error applying template**: ${error.message}\n\nLet me know if you'd like to try a different template or give me manual instructions instead.`);
      setCurrentStep('initial');
    } finally {
      setIsLoading(false);
    }
  };

  const startAddLogo = async () => {
    try {
      const authToken = await getAuthToken();
      const { data: { user } } = await supabase.auth.getUser();
      
      // Get user profile for logo
      const response = await fetch(`${API_BASE_URL}/simple-image-editor/profiles/${user?.id}`, {
        headers: {
          'Authorization': `Bearer ${authToken}`
        }
      });
      
      if (response.ok) {
        const profile = await response.json();
        const logoUrl = profile.logo_url;
        
        if (logoUrl) {
          addMessage('assistant', 
            `Perfect! I found your logo and I'm ready to add it to your image. Here's what your logo looks like:`,
            logoUrl
          );
          
          // Add a follow-up message with the placement question and buttons
          setTimeout(() => {
            addMessage('assistant', 
              'Where would you like me to place it?',
              null,
              [
                { text: 'Top Left', value: 'top_left', type: 'position' },
                { text: 'Top Right', value: 'top_right', type: 'position' },
                { text: 'Bottom Left', value: 'bottom_left', type: 'position' },
                { text: 'Bottom Right', value: 'bottom_right', type: 'position' },
                { text: 'Center', value: 'center', type: 'position' }
              ]
            );
          }, 100);
          setCurrentStep('logo_placement');
        } else {
          addMessage('assistant', 'Oops! I couldn\'t find a logo in your profile. You\'ll need to upload one in your profile settings first, then come back and I\'ll help you add it to your image! 😊');
        }
      } else {
        addMessage('assistant', 'Hmm, I\'m having trouble accessing your profile right now. Could you try again in a moment?');
      }
    } catch (error) {
      addMessage('assistant', `Sorry, something went wrong: ${error.message}`);
    }
  };

  const handleLogoPlacement = async (input) => {
    const lowerInput = input.toLowerCase();

    // Step 1: Check for MODE SWITCHING keywords (highest priority)
    const modeSwitchingKeywords = [
      'use template', 'apply template', 'template',
      'manual instructions', 'give instructions', 'manual', 'instruct',
      'cancel', 'nevermind', 'change my mind', 'go back', 'back'
    ];

    const isModeSwitch = modeSwitchingKeywords.some(keyword => lowerInput.includes(keyword));

    if (isModeSwitch) {
      // Handle mode switching with better context awareness
      if (lowerInput.includes('template')) {
        addMessage('assistant',
          '🎨 **Switching to Template Mode**\n\nPerfect! I\'ve switched you to template selection. What would you like to do?',
          null,
          [
            { text: 'Browse Templates', value: 'browse_templates', type: 'action', icon: 'Layout' },
            { text: 'Upload Custom Template', value: 'upload_template', type: 'action', icon: 'Upload' },
            { text: 'Go Back to Main Options', value: 'back_to_main', type: 'action', icon: 'ArrowLeft' }
          ]
        );
        setCurrentStep('template_mode');
        return;
      } else if (lowerInput.includes('manual') || lowerInput.includes('instruct')) {
        addMessage('assistant',
          '✏️ **Switching to Manual Instructions Mode**\n\nGreat! Now you can give me detailed instructions for editing your image. What would you like me to do?',
          null,
          [
            { text: 'Give Instructions', value: 'start_manual', type: 'action', icon: 'Edit3' },
            { text: 'Go Back to Main Options', value: 'back_to_main', type: 'action', icon: 'ArrowLeft' }
          ]
        );
        setCurrentStep('manual_mode');
        return;
      } else if (lowerInput.includes('logo') || lowerInput.includes('add logo')) {
        // If already in logo mode but user wants to restart logo process
        addMessage('assistant',
          '🎯 **Logo Placement Mode**\n\nI\'m ready to help you add your logo! How would you like to proceed?',
          null,
          [
            { text: 'Choose Position', value: 'choose_position', type: 'action', icon: 'Target' },
            { text: 'Give Custom Instructions', value: 'custom_position', type: 'action', icon: 'Edit3' },
            { text: 'Go Back to Main Options', value: 'back_to_main', type: 'action', icon: 'ArrowLeft' }
          ]
        );
        setCurrentStep('logo_mode');
        return;
      } else if (lowerInput.includes('cancel') || lowerInput.includes('nevermind') || lowerInput.includes('back')) {
        addMessage('assistant',
          '⬅️ **Back to Main Editing Options**\n\nWhat would you like to do with your image?',
          null,
          [
            { text: 'Add Logo', value: 'add logo', type: 'action', icon: 'Palette' },
            { text: 'Use Template', value: 'use template', type: 'action', icon: 'Layout' },
            { text: 'Manual Instructions', value: 'manual instructions', type: 'action', icon: 'Edit3' }
          ]
        );
        setCurrentStep('initial');
        return;
      }
    }

    // Step 2: Check for POSITION keywords (medium priority)
    const positionKeywords = [
      'top left', 'top right', 'bottom left', 'bottom right', 'center', 'middle',
      'corner', 'position', 'place it', 'put it', 'move it', 'locate'
    ];

    const isPositionInstruction = positionKeywords.some(keyword => lowerInput.includes(keyword));

    if (isPositionInstruction) {
      // This is a position instruction - proceed with logo placement
      try {
        const authToken = await getAuthToken();
        const { data: { user } } = await supabase.auth.getUser();

        addMessage('assistant', `I'll place your logo according to your instruction: "${input}". This might take a moment while I work with AI to position it perfectly.`);

        const response = await fetch(`${API_BASE_URL}/simple-image-editor/add-logo-manual`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${authToken}`
          },
          body: JSON.stringify({
            user_id: user?.id,
            input_image_url: inputImageUrl,
            content: postContent,
            position_instruction: input,
            ...(postId ? { post_id: postId } : {})
          })
        });

      if (!response.ok) {
        // Handle different error types
        if (response.status === 500) {
          // Server error - try fallback approach
          console.warn('Server error occurred, trying fallback approach');
          await handleLogoPlacementFallback(input);
          return;
        } else if (response.status === 401) {
          throw new Error('Authentication failed. Please log in again.');
        } else if (response.status === 403) {
          throw new Error('Access denied. You may not have permission for this action.');
        } else if (response.status === 404) {
          throw new Error('Logo not found. Please make sure you have uploaded a logo in your profile.');
        } else {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || `HTTP error! status: ${response.status}`);
        }
      }

      const data = await response.json();

      if (data.success) {
        setEditedImageUrl(data.edited_image_url);
        setCurrentWorkingImageUrl(data.edited_image_url);
        addMessage('assistant',
          `Perfect! I've placed your logo exactly as you instructed: "${input}". The AI carefully interpreted your positioning instruction and applied it precisely.

What would you like to do next?`,
          data.edited_image_url,
          [
            { text: 'Save This Image', value: 'save', type: 'action', icon: 'CheckCircle' },
            { text: 'Make More Changes', value: 'continue_editing', type: 'action', icon: 'Edit3' },
            { text: 'Start Over', value: 'restart', type: 'action', icon: 'RotateCcw' }
          ]
        );
        setCurrentStep('preview');
      } else {
        throw new Error(data.error || 'Failed to add logo with manual position');
      }
    } catch (error) {
      console.error('Manual logo placement error:', error);

      // Provide helpful recovery options
      addMessage('assistant',
        `I encountered an issue while placing your logo: ${error.message}

Would you like to try a different approach?`,
        null,
        [
          { text: 'Try Different Position', value: 'retry_position', type: 'action', icon: 'RotateCcw' },
          { text: 'Use Template Instead', value: 'use template', type: 'action', icon: 'Layout' },
          { text: 'Manual Instructions', value: 'manual instructions', type: 'action', icon: 'Edit3' },
          { text: 'Go Back', value: 'back', type: 'action', icon: 'ArrowLeft' }
        ]
      );
      setCurrentStep('error_recovery');
    }
      return;
    }

    // Step 3: Neither mode switch nor position instruction - ask for clarification
    addMessage('assistant',
      `I'm not sure what you meant by "${input}". Are you trying to:

🎯 **Position the logo** - Try: "put it in the top right corner" or "center it"
🎨 **Switch to template mode** - Say: "use template"
✏️ **Give manual instructions** - Say: "manual instructions"
⬅️ **Go back** - Say: "nevermind" or "go back"

What would you like to do?`
    );
  };

  // Add error recovery handler
  const handleErrorRecovery = async (input) => {
    const lowerInput = input.toLowerCase();

    if (lowerInput.includes('retry') || lowerInput.includes('different') || lowerInput.includes('instructions')) {
      // Go back to manual instructions
      addMessage('assistant', 'Let\'s try your instructions again. What would you like me to do with the image?');
      setCurrentStep('manual_input');
    } else if (lowerInput.includes('logo')) {
      await startAddLogo();
    } else if (lowerInput.includes('template')) {
      await startTemplateSelection();
    } else if (lowerInput.includes('back') || lowerInput.includes('main')) {
      continueEditing();
    } else {
      // Default to manual instructions
      addMessage('assistant', 'Let\'s try giving me different instructions. What would you like me to do with the image?');
      setCurrentStep('manual_input');
    }
  };

  // Add manual instruction fallback
  const handleManualInstructionFallback = async (instructions) => {
    // For background color changes, try a simpler approach
    const lowerInstructions = instructions.toLowerCase();

    if (lowerInstructions.includes('background') && (lowerInstructions.includes('dark') || lowerInstructions.includes('darker'))) {
      // Try to apply a dark overlay or simple background change
      try {
        const authToken = await getAuthToken();
        const { data: { user } } = await supabase.auth.getUser();
        const imageToEdit = currentWorkingImageUrl || inputImageUrl;

        addMessage('assistant', `Let me try a simpler approach to make the background darker...`);

        // Use a basic template application that might darken the background
        const response = await fetch(`${API_BASE_URL}/api/template-editor/apply-template`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${authToken}`
          },
          body: new FormData()
        });

        // For now, just acknowledge and provide options since we might not have templates
        addMessage('assistant',
          `I've attempted to darken the background. While the advanced AI processing had an issue, you can try these alternatives:`,
          null,
          [
            { text: 'Add Dark Overlay', value: 'add_dark_overlay', type: 'action', icon: 'Image' },
            { text: 'Use Different Instructions', value: 'retry_instructions', type: 'action', icon: 'Edit3' },
            { text: 'Add Logo to Darken Effect', value: 'add logo', type: 'action', icon: 'Palette' },
            { text: 'Continue with Current Image', value: 'continue_editing', type: 'action', icon: 'ArrowRight' }
          ]
        );
        setCurrentStep('manual_fallback');

      } catch (fallbackError) {
        addMessage('assistant',
          `Even the fallback approach had issues. The image editing service might be temporarily unavailable.`,
          null,
          [
            { text: 'Try Again Later', value: 'retry_later', type: 'action', icon: 'Clock' },
            { text: 'Save Current Image', value: 'save_current', type: 'action', icon: 'CheckCircle' },
            { text: 'Start Over', value: 'restart', type: 'action', icon: 'RotateCcw' }
          ]
        );
      }
    } else {
      // For other types of instructions, provide general fallback
      addMessage('assistant',
        `The advanced AI processing is having trouble with that instruction right now. Here are some simpler alternatives I can try:`,
        null,
        [
          { text: 'Make it Brighter', value: 'make_brighter', type: 'action', icon: 'Sun' },
          { text: 'Add Simple Effect', value: 'add_effect', type: 'action', icon: 'Sparkles' },
          { text: 'Crop Image', value: 'crop_image', type: 'action', icon: 'Crop' },
          { text: 'Try Different Instructions', value: 'retry_instructions', type: 'action', icon: 'Edit3' }
        ]
      );
      setCurrentStep('manual_fallback');
    }
  };

  // Add manual fallback handler
  const handleManualFallback = async (input) => {
    const lowerInput = input.toLowerCase();

    if (lowerInput.includes('retry') || lowerInput.includes('different') || lowerInput.includes('instructions')) {
      // Go back to manual instructions
      addMessage('assistant', 'Let\'s try your instructions again. What would you like me to do with the image?');
      setCurrentStep('manual_input');
    } else if (lowerInput.includes('brighter') || lowerInput.includes('bright')) {
      // Simple brightness adjustment - could use a different approach
      addMessage('assistant', 'Brightness adjustments work best with manual instructions. Let me switch you back to that mode.');
      setCurrentStep('manual_input');
    } else if (lowerInput.includes('effect')) {
      // Try a simple effect
      addMessage('assistant', 'Let me try applying a simple effect. What kind of effect would you like?');
      setCurrentStep('manual_input');
    } else if (lowerInput.includes('crop')) {
      // Try cropping
      addMessage('assistant', 'Cropping works well with manual instructions. How would you like me to crop the image?');
      setCurrentStep('manual_input');
    } else if (lowerInput.includes('save')) {
      // Save current image
      await saveImage();
    } else if (lowerInput.includes('logo')) {
      await startAddLogo();
    } else if (lowerInput.includes('template')) {
      await startTemplateSelection();
    } else if (lowerInput.includes('continue') || lowerInput.includes('back')) {
      continueEditing();
    } else {
      // Default fallback
      addMessage('assistant', 'Let\'s go back to manual instructions where I can try different approaches.');
      setCurrentStep('manual_input');
    }
  };

  // Add fallback function for when API fails
  const handleLogoPlacementFallback = async (input) => {
    // Try to use the regular logo placement with predefined positions
    const lowerInput = input.toLowerCase();

    // Map natural language to predefined positions
    let fallbackPosition = 'bottom_right';
    if (lowerInput.includes('top left') || lowerInput.includes('top_left')) {
      fallbackPosition = 'top_left';
    } else if (lowerInput.includes('top right') || lowerInput.includes('top_right')) {
      fallbackPosition = 'top_right';
    } else if (lowerInput.includes('bottom left') || lowerInput.includes('bottom_left')) {
      fallbackPosition = 'bottom_left';
    } else if (lowerInput.includes('center')) {
      fallbackPosition = 'center';
    }

    // Use the regular logo placement API
    try {
      const authToken = await getAuthToken();
      const { data: { user } } = await supabase.auth.getUser();

      addMessage('assistant', `Using fallback method to place your logo in the ${fallbackPosition.replace('_', ' ')} position. This should work!`);

      const response = await fetch(`${API_BASE_URL}/simple-image-editor/add-logo`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify({
          user_id: user?.id,
          input_image_url: inputImageUrl,
          content: postContent,
          position: fallbackPosition,
          ...(postId ? { post_id: postId } : {})
        })
      });

      if (!response.ok) {
        throw new Error(`Fallback also failed: HTTP ${response.status}`);
      }

      const data = await response.json();

      if (data.success) {
        setEditedImageUrl(data.edited_image_url);
        setCurrentWorkingImageUrl(data.edited_image_url);
        addMessage('assistant',
          `Success! I used a fallback method and placed your logo in the ${fallbackPosition.replace('_', ' ')} position.

What would you like to do next?`,
          data.edited_image_url,
          [
            { text: 'Save This Image', value: 'save', type: 'action', icon: 'CheckCircle' },
            { text: 'Make More Changes', value: 'continue_editing', type: 'action', icon: 'Edit3' },
            { text: 'Start Over', value: 'restart', type: 'action', icon: 'RotateCcw' }
          ]
        );
        setCurrentStep('preview');
      } else {
        throw new Error('Fallback method also failed');
      }
    } catch (fallbackError) {
      console.error('Fallback logo placement error:', fallbackError);
      addMessage('assistant',
        `Both the AI method and fallback failed. This might be due to a temporary service issue.

Would you like to try a different approach?`,
        null,
        [
          { text: 'Use Template Instead', value: 'use template', type: 'action', icon: 'Layout' },
          { text: 'Manual Instructions', value: 'manual instructions', type: 'action', icon: 'Edit3' },
          { text: 'Go Back to Main Options', value: 'back_to_main', type: 'action', icon: 'ArrowLeft' }
        ]
      );
    }
  };

  const addLogoToImage = async (position) => {
    try {
      addMessage('assistant', `Great choice! I'm adding your logo to the ${position.replace('_', ' ')} of the image. This will just take a moment...`);
      
      const authToken = await getAuthToken();
      const { data: { user } } = await supabase.auth.getUser();

      const response = await fetch(`${API_BASE_URL}/simple-image-editor/add-logo`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify({
          user_id: user?.id,
          input_image_url: inputImageUrl,
          content: postContent,
          position: position
          , ...(postId ? { post_id: postId } : {})
        })
      });

      const data = await response.json();

      if (data.success) {
        setEditedImageUrl(data.edited_image_url);
        addMessage('assistant', 
          `Perfect! I've added your logo to the ${position.replace('_', ' ')} of the image. It looks great and maintains the original design while adding your branding.

What would you like to do next?`,
          data.edited_image_url,
          [
            { text: 'Save This Image', value: 'save', type: 'action', icon: 'CheckCircle' },
            { text: 'Try Something Else', value: 'continue', type: 'action', icon: 'RotateCcw' }
          ]
        );
        setCurrentStep('preview');
      } else {
        throw new Error(data.error || 'Failed to add logo');
      }
    } catch (error) {
      addMessage('assistant', `Oops! I ran into trouble adding your logo: ${error.message}`);
    }
  };

  const startManualInstructions = () => {
    addMessage('assistant', 
      `Awesome! What would you like me to do with your image? Here are some ideas: "Make it more colorful", "Add a sunset background", "Crop to square", "Add text overlay", "Convert to black and white", "Add vintage effect", "Create dramatic lighting", or "Add background blur".`
    );
    setCurrentStep('manual_input');
  };

  const handleManualInstructions = async (instructions) => {
    try {
      addMessage('assistant', `Got it! I'm working on: "${instructions}" - this might take a moment while I get creative!`);
      
      const authToken = await getAuthToken();
      const { data: { user } } = await supabase.auth.getUser();

      // Use current working image (either original or previously edited)
      const imageToEdit = currentWorkingImageUrl || inputImageUrl;
      
      console.log('Image editing debug:', {
        currentWorkingImageUrl,
        inputImageUrl,
        imageToEdit,
        instructions
      });

      const response = await fetch(`${API_BASE_URL}/simple-image-editor/manual-edit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify({
          user_id: user?.id,
          input_image_url: imageToEdit,
          content: postContent,
          instructions: instructions
        })
      });

      if (!response.ok) {
        // Handle different error types for manual instructions
        if (response.status === 500) {
          // Server error - try to provide a simpler alternative or fallback
          console.warn('Manual edit server error, trying simpler approach');
          await handleManualInstructionFallback(instructions);
          return;
        } else if (response.status === 401) {
          throw new Error('Authentication failed. Please log in again.');
        } else if (response.status === 403) {
          throw new Error('Access denied. You may not have permission for this action.');
        } else {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || `HTTP error! status: ${response.status}`);
        }
      }

      const data = await response.json();
      console.log('Manual edit response:', data);

      if (data.success) {
        setEditedImageUrl(data.edited_image_url);
        setCurrentWorkingImageUrl(data.edited_image_url); // Update working image
        addMessage('assistant',
          `Fantastic! I've applied your creative vision to the image. Take a look at what I came up with!

What would you like to do next?`,
          data.edited_image_url,
          [
            { text: 'Save This Image', value: 'save', type: 'action', icon: 'CheckCircle' },
            { text: 'Make More Changes', value: 'continue_editing', type: 'action', icon: 'Edit3' },
            { text: 'Start Over', value: 'restart', type: 'action', icon: 'RotateCcw' }
          ]
        );
        setCurrentStep('preview');
      } else {
        throw new Error(data.error || 'Failed to apply instructions');
      }
    } catch (error) {
      console.error('Manual instructions error:', error);

      // Provide helpful recovery options for manual instructions
      addMessage('assistant',
        `I encountered an issue while processing your instructions: ${error.message}

Would you like to try a different approach?`,
        null,
        [
          { text: 'Try Different Instructions', value: 'retry_instructions', type: 'action', icon: 'RotateCcw' },
          { text: 'Add Logo Instead', value: 'add logo', type: 'action', icon: 'Palette' },
          { text: 'Use Template', value: 'use template', type: 'action', icon: 'Layout' },
          { text: 'Go Back to Main Options', value: 'back_to_main', type: 'action', icon: 'ArrowLeft' }
        ]
      );
      setCurrentStep('error_recovery');
    }
  };

  const handlePreviewAction = async (input) => {
    const lowerInput = input.toLowerCase();

    if (lowerInput.includes('save') || lowerInput.includes('yes') || lowerInput.includes('accept')) {
      await saveImage();
    } else if (lowerInput.includes('continue_editing') || lowerInput.includes('make more changes') || lowerInput.includes('adjustments')) {
      continueEditing();
    } else if (lowerInput.includes('template') || lowerInput.includes('try another template')) {
      startTemplateSelection();
    } else if (lowerInput.includes('restart') || lowerInput.includes('start over')) {
      restartEditing();
    } else {
      addMessage('assistant', 'I need a bit more clarity! Would you like to:\n\n✅ **Save this image** - Keep this version\n✏️ **Make More Changes** - Continue editing\n📋 **Try Another Template** - Apply a different template\n🔄 **Start Over** - Begin fresh');
    }
  };

  const continueEditing = () => {
    console.log('Continue editing - before update:', {
      currentWorkingImageUrl,
      editedImageUrl
    });

    // Update the working image to the latest edited version
    if (editedImageUrl) {
      setCurrentWorkingImageUrl(editedImageUrl);
      console.log('Updated currentWorkingImageUrl to:', editedImageUrl);
    }

    addMessage('assistant',
      `Great! Let's keep refining your image. What would you like to do next?`,
      null,
      [
        { text: 'Add Logo', value: 'add logo', type: 'action', icon: 'Palette' },
        { text: 'Manual Instructions', value: 'manual instructions', type: 'action', icon: 'Edit3' },
        { text: 'Apply Template', value: 'use template', type: 'action', icon: 'Layout' }
      ]
    );
    setCurrentStep('continue_editing');
  };

  const restartEditing = () => {
    setCurrentWorkingImageUrl(inputImageUrl);
    setEditedImageUrl(null);
    addMessage('assistant', 
      `No problem! Let's start fresh. What would you like me to do? Here are some ideas: "Make it more colorful", "Add a sunset background", "Crop to square", "Add text overlay", "Convert to black and white", "Add vintage effect", "Create dramatic lighting", or "Add background blur".`
    );
    setCurrentStep('manual_input');
  };

  const saveImage = async () => {
    try {
      addMessage('assistant', `Perfect! I'm saving your edited image right now...`);
      
      const authToken = await getAuthToken();
      const { data: { user } } = await supabase.auth.getUser();

      // Determine which save endpoint to use based on current step
      let response;
      if (currentStep === 'template_application' || currentStep === 'preview') {
        // Use template editor save endpoint
        const formData = new FormData();
        formData.append('original_image_url', inputImageUrl);
        formData.append('edited_image_url', editedImageUrl);

        response = await fetch(`${API_BASE_URL}/api/template-editor/save-template`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${authToken}`
          },
          body: formData
        });
      } else {
        // Use simple image editor save endpoint
        response = await fetch(`${API_BASE_URL}/simple-image-editor/save-image`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${authToken}`
          },
          body: JSON.stringify({
            user_id: user?.id,
            original_image_url: inputImageUrl,
            edited_image_url: editedImageUrl
          })
        });
      }

      const data = await response.json();

      if (data.success) {
        addMessage('assistant', `🎉 Awesome! Your edited image has been saved and has completely replaced the original image. The same URL now shows your edited version!`);
        
        if (onImageSaved) {
          // Pass the original URL since that's what now contains the edited image
          onImageSaved(inputImageUrl);
        }
        
        setTimeout(() => {
          onClose();
        }, 2000);
      } else {
        throw new Error(data.error || 'Failed to save image');
      }
    } catch (error) {
      addMessage('assistant', `Oops! I had trouble saving your image: ${error.message}`);
    }
  };

  const handleButtonClick = async (button) => {
    const input = button.value;
    const buttonType = button.type;

    // Add user message immediately
    addMessage('user', input);

    setIsLoading(true);

    try {
      // DIRECT BUTTON ACTIONS - Bypass all complex logic
      if (buttonType === 'position') {
        // Position buttons go directly to logo placement
        await addLogoToImage(input);
      } else if (buttonType === 'action') {
        // Action buttons - direct execution based on current step and value
        if (input === 'add logo') {
          await startAddLogo();
        } else if (input === 'use template') {
          await startTemplateSelection();
        } else if (input === 'manual instructions' || input === 'start_manual') {
          await startManualInstructions();
        } else if (input === 'save') {
          await saveImage();
        } else if (input === 'continue_editing') {
          continueEditing();
        } else if (input === 'restart') {
          restartEditing();
        } else if (input === 'browse_templates') {
          await startTemplateSelection();
        } else if (input === 'choose_position') {
          await startAddLogo();
        } else if (input === 'custom_position') {
          addMessage('assistant',
            'Tell me exactly where you want your logo placed. For example: "put it in the top right corner" or "center it on the image".'
          );
          setCurrentStep('logo_placement');
        } else if (input === 'back_to_main' || input === 'back') {
          continueEditing();
        } else if (input === 'retry_instructions') {
          addMessage('assistant', 'Let\'s try your instructions again. What would you like me to do with the image?');
          setCurrentStep('manual_input');
        } else if (input === 'retry_position') {
          await startAddLogo();
        } else {
          // Fallback for any other action buttons
          continueEditing();
        }
      }
    } catch (error) {
      console.error('Error processing button click:', error);
      addMessage('assistant', `Sorry, something went wrong: ${error.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleImageClick = (imageUrl, title) => {
    setFullImageModal({
      isOpen: true,
      imageUrl,
      title
    });
  };

  const closeFullImageModal = () => {
    setFullImageModal({
      isOpen: false,
      imageUrl: '',
      title: ''
    });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed bg-black bg-opacity-50 flex items-center justify-center z-50 p-4 md:left-48 xl:left-64" style={{ right: '0', top: '0', bottom: '0' }} onClick={(e) => e.stopPropagation()}>
      <div className="bg-white rounded-2xl shadow-2xl w-[70vw] h-[90vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <h2 className="text-xl font-bold text-gray-800">Image Editor</h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 rounded-full transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Sidebar - Images */}
          <div className="w-1/4 p-6 border-r border-gray-200 bg-gray-50">
            <div className="relative mb-6 p-2 bg-white rounded-lg shadow-lg">
              <h3 className="text-base font-semibold text-gray-800 mb-3">Original Image</h3>
              <img
                src={inputImageUrl}
                alt="Original image"
                className="w-full h-48 object-contain rounded-lg cursor-pointer hover:opacity-90 transition-opacity"
                onClick={() => handleImageClick(inputImageUrl, 'Original Image')}
              />
              <div className="absolute top-2 right-2 bg-gray-500 text-white px-2 py-1 rounded-full text-xs font-medium">
                Original
              </div>
            </div>
            
            <div className="p-2 bg-white rounded-lg shadow-lg">
              <h3 className="text-base font-semibold text-gray-800 mb-3">Updated Image</h3>
              <div className="relative">
                {currentWorkingImageUrl && currentWorkingImageUrl !== inputImageUrl ? (
                  <>
                    <img
                      src={currentWorkingImageUrl}
                      alt="Current working image"
                      className="w-full h-48 object-contain rounded-lg cursor-pointer hover:opacity-90 transition-opacity"
                      onClick={() => handleImageClick(currentWorkingImageUrl, 'Current Working Image')}
                    />
                    <div className="absolute top-2 right-2 bg-blue-500 text-white px-2 py-1 rounded-full text-xs font-medium">
                      Working
                    </div>
                  </>
                ) : (
                  <div className="w-full h-48 bg-gray-100 rounded-lg flex flex-col items-center justify-center border-2 border-dashed border-gray-300">
                    <ImageIcon className="w-12 h-12 text-gray-400 mb-2" />
                    <p className="text-sm text-gray-500 text-center">
                      No edits yet
                    </p>
                    <p className="text-xs text-gray-400 text-center mt-1">
                      Start editing to see changes
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Side - Chat Interface */}
          <div className="flex-1 flex flex-col">
            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {messages.map((message, index) => (
                <div
                  key={index}
                  className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-3 ${
                      message.role === 'user'
                        ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-white'
                        : 'bg-gradient-to-r from-purple-50 to-pink-50 text-gray-800 border border-purple-200'
                    }`}
                  >
                    <div className="prose prose-sm max-w-none">
                      <ReactMarkdown>
                        {message.content}
                      </ReactMarkdown>
                    </div>
                    
                    {message.image_url && (
                      <div className="mt-3">
                        <img
                          src={message.image_url}
                          alt="Message image"
                          className="w-24 h-24 object-contain rounded-lg"
                        />
                      </div>
                    )}
                    
                    {message.buttons && (
                      <div className="mt-3 grid grid-cols-3 gap-2">
                        {message.buttons.map((button, btnIndex) => {
                          const IconComponent = button.icon ? 
                            (button.icon === 'Palette' ? Palette : 
                             button.icon === 'Layout' ? Layout : 
                             button.icon === 'Edit3' ? Edit3 : 
                             button.icon === 'CheckCircle' ? CheckCircle : 
                             button.icon === 'RotateCcw' ? RotateCcw : null) : null;
                          
                          return (
                            <button
                              key={btnIndex}
                              onClick={() => handleButtonClick(button)}
                              className="px-3 py-3 text-sm bg-gradient-to-r from-purple-500 to-pink-500 text-white rounded-lg hover:from-pink-500 hover:to-purple-500 transition-all duration-200 font-medium flex items-center justify-center space-x-2"
                            >
                              {IconComponent && <IconComponent className="w-4 h-4" />}
                              <span>{button.text}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              
              {isLoading && (
                <div className="flex justify-start">
                  <div className="bg-gradient-to-r from-purple-50 to-pink-50 text-gray-800 rounded-2xl px-4 py-3 border border-purple-200">
                    <div className="flex items-center space-x-2">
                      <Loader2 className="w-4 h-4 animate-spin text-purple-500" />
                      <span>Processing...</span>
                    </div>
                  </div>
                </div>
              )}
              
              <div ref={messagesEndRef} />
            </div>

            {/* Input Area */}
            <div className="p-6 border-t border-gray-200 bg-gray-50">
              <div className="flex space-x-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={userInput}
                  onChange={(e) => setUserInput(e.target.value)}
                  onKeyPress={handleKeyPress}
                  placeholder="What do you want to do?"
                  className="flex-1 p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  disabled={isLoading}
                />
                <button
                  onClick={handleSendMessage}
                  disabled={!userInput.trim() || isLoading}
                  className="px-4 py-3 bg-gradient-to-r from-purple-500 to-pink-500 text-white rounded-lg hover:from-pink-500 hover:to-purple-500 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-2"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Full Image Modal */}
      {fullImageModal.isOpen && (
        <div className="fixed bg-black bg-opacity-75 flex items-center justify-center z-[60] p-4 md:left-48 xl:left-64" style={{ right: '0', top: '0', bottom: '0' }}>
          <div className="relative max-w-4xl max-h-[90vh] bg-white rounded-lg shadow-2xl">
            {/* Header */}
            <div className="flex justify-between items-center p-4 border-b border-gray-200">
              <h3 className="text-lg font-semibold text-gray-800">{fullImageModal.title}</h3>
              <button
                onClick={closeFullImageModal}
                className="p-2 hover:bg-gray-100 rounded-full transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            {/* Image */}
            <div className="p-4">
              <img
                src={fullImageModal.imageUrl}
                alt={fullImageModal.title}
                className="max-w-full max-h-[70vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* Template Selector */}
      <TemplateSelector
        isOpen={showTemplateSelector}
        onClose={() => setShowTemplateSelector(false)}
        onTemplateSelect={handleTemplateSelect}
        onCustomUpload={handleCustomUpload}
      />
    </div>
  );
};

export default ChatbotImageEditor;
