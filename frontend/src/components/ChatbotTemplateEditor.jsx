import React, { useState, useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useNotifications } from '../contexts/NotificationContext'
import { supabase } from '../lib/supabase'
import { 
  Upload, 
  Image, 
  Palette, 
  Wand2, 
  Save, 
  RotateCcw, 
  Eye, 
  Download,
  X,
  Check,
  Loader2,
  Sparkles,
  Layers
} from 'lucide-react'
import TemplateSelector from './TemplateSelector'
import ChatbotImageEditor from './ChatbotImageEditor'

// Get API URL with proper fallback
const getApiBaseUrl = () => {
  const envUrl = import.meta.env.VITE_API_URL
  if (envUrl) {
    if (envUrl.startsWith(':')) {
      return `http://localhost${envUrl}`
    }
    if (!envUrl.startsWith('http://') && !envUrl.startsWith('https://')) {
      return `http://${envUrl}`
    }
    return envUrl
  }
  return 'http://localhost:8000'
}
const API_BASE_URL = getApiBaseUrl().replace(/\/$/, '')

const ChatbotTemplateEditor = ({ 
  isOpen, 
  onClose, 
  postId, 
  postData,
  onSave 
}) => {
  const { user } = useAuth()
  const { showSuccess, showError, showLoading } = useNotifications()
  
  // State management
  const [currentStep, setCurrentStep] = useState(1)
  const [workflowId, setWorkflowId] = useState(null)
  const [isProcessing, setIsProcessing] = useState(false)
  
  // Template selection
  const [selectedTemplate, setSelectedTemplate] = useState(null)
  const [templateImage, setTemplateImage] = useState(null)
  const [premadeTemplates, setPremadeTemplates] = useState([])
  const [categories, setCategories] = useState([])
  const [selectedCategory, setSelectedCategory] = useState('all')
  
  // Custom template upload
  const [customTemplateFile, setCustomTemplateFile] = useState(null)
  
  // Workflow state
  const [workflowStatus, setWorkflowStatus] = useState('idle')
  const [finalTemplate, setFinalTemplate] = useState(null)
  const [customInstructions, setCustomInstructions] = useState('')
  const [userSatisfied, setUserSatisfied] = useState(false)
  
  // Preview states
  const [showPreview, setShowPreview] = useState(false)
  const [previewImage, setPreviewImage] = useState(null)
  const [showTemplateSelector, setShowTemplateSelector] = useState(false)
  const [isLogoEditorOpen, setIsLogoEditorOpen] = useState(false)
  const [logoEditorContext, setLogoEditorContext] = useState({ imageUrl: null, content: '' })

  useEffect(() => {
    if (isOpen) {
      loadPremadeTemplates()
      loadCategories()
      // Reset state when modal opens
      setCurrentStep(1)
      setWorkflowId(null)
      setFinalTemplate(null)
      setCustomInstructions('')
      setUserSatisfied(false)
      setShowTemplateSelector(false)
      setIsLogoEditorOpen(false)
      setLogoEditorContext({ imageUrl: null, content: '' })
    }
  }, [isOpen])

  const getAuthToken = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token
  }

  const loadPremadeTemplates = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/template-editor/premade-templates`, {
        headers: {
          'Authorization': `Bearer ${await getAuthToken()}`
        }
      })
      const data = await response.json()
      if (data.success) {
        setPremadeTemplates(data.templates)
      }
    } catch (error) {
      console.error('Error loading templates:', error)
    }
  }

  const loadCategories = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/template-editor/categories`, {
        headers: {
          'Authorization': `Bearer ${await getAuthToken()}`
        }
      })
      const data = await response.json()
      if (data.success) {
        setCategories(data.categories)
      }
    } catch (error) {
      console.error('Error loading categories:', error)
    }
  }

  const getBaseImageForLogo = () => {
    if (finalTemplate) return finalTemplate
    if (postData?.primary_image_url) return postData.primary_image_url
    if (postData?.images && postData.images.length > 0) return postData.images[0]
    return null
  }

  const handleAddLogoClick = () => {
    const imageUrl = getBaseImageForLogo()
    if (!imageUrl) {
      showError('No image available to add your logo. Upload one or generate a template first.')
      return
    }

    setLogoEditorContext({
      imageUrl,
      content: postData?.content || ''
    })
    setIsLogoEditorOpen(true)
  }

  const handleLogoImageSaved = (imageUrl) => {
    setFinalTemplate(imageUrl)
    setCurrentStep(2)
    setCustomInstructions('')
    showSuccess('Your logo has been added! Preview updated.')
    onSave && onSave(imageUrl)
    setIsLogoEditorOpen(false)
  }

  const startTemplateEditing = async () => {
    if (!postId) {
      showError('Post ID is required')
      return
    }

    setIsProcessing(true)
    showLoading('Starting template editing process...')

    try {
      const formData = new FormData()
      formData.append('post_id', postId)  // Use post_id instead of content_id
      
      if (selectedTemplate) {
        formData.append('template_id', selectedTemplate.id)
      } else if (customTemplateFile) {
        formData.append('template_image', customTemplateFile)
      } else {
        showError('Please select a template or upload a custom template')
        setIsProcessing(false)
        return
      }

      const response = await fetch(`${API_BASE_URL}/api/template-editor/start-editing`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${await getAuthToken()}`
        },
        body: formData
      })

      const data = await response.json()
      
      if (data.success) {
        setWorkflowId(data.workflow_id)
        setCurrentStep(2)
        setWorkflowStatus('processing')
        showSuccess('Template editing started successfully!')
      } else {
        showError(data.error || 'Failed to start template editing')
      }
    } catch (error) {
      showError('Error starting template editing: ' + error.message)
    } finally {
      setIsProcessing(false)
    }
  }

  const continueWorkflow = async (action) => {
    if (!workflowId) return

    setIsProcessing(true)

    try {
      const formData = new FormData()
      formData.append('workflow_id', workflowId)
      formData.append('user_satisfied', action === 'save')
      formData.append('custom_instructions', customInstructions)
      formData.append('needs_restart', action === 'restart')

      const response = await fetch(`${API_BASE_URL}/api/template-editor/continue-workflow`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${await getAuthToken()}`
        },
        body: formData
      })

      const data = await response.json()
      
      if (data.success) {
        if (data.final_template) {
          setFinalTemplate(data.final_template)
          setPreviewImage(data.final_template)
        }
        
        if (action === 'save') {
          handleSaveTemplate()
        } else if (action === 'restart') {
          setCurrentStep(1)
          setWorkflowId(null)
          setFinalTemplate(null)
          setCustomInstructions('')
        }
      } else {
        showError(data.error || 'Failed to continue workflow')
      }
    } catch (error) {
      showError('Error continuing workflow: ' + error.message)
    } finally {
      setIsProcessing(false)
    }
  }

  const handleSaveTemplate = async () => {
    if (!finalTemplate || !postId) return

    try {
      setIsProcessing(true)
      showLoading('Saving edited image...')

      // Convert base64 to blob
      const response = await fetch(finalTemplate)
      const blob = await response.blob()
      
      // Upload to Supabase storage
      const fileExt = 'jpg'
      const fileName = `template_edited_${Date.now()}.${fileExt}`
      
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('ai-generated-images')
        .upload(fileName, blob, {
          contentType: 'image/jpeg',
          upsert: false
        })

      if (uploadError) throw uploadError

      // Get public URL
      const { data: urlData } = supabase.storage
        .from('ai-generated-images')
        .getPublicUrl(fileName)

      const imageUrl = urlData.publicUrl

      // Update content_posts or blog_posts with new image based on content type
      const { data: { session } } = await supabase.auth.getSession()
      
      // Check if this is a blog post or social media post
      const isBlogPost = postData?.content_type === 'blog' || postData?.platform === 'wordpress'
      
      let endpoint
      let updateBody
      
      if (isBlogPost) {
        // Update blog_posts.featured_image
        endpoint = `${API_BASE_URL}/blogs/${postId}`
        updateBody = {
          featured_image: imageUrl
        }
      } else {
        // Update content_posts.primary_image_url
        endpoint = `${API_BASE_URL}/content/posts/${postId}`
        updateBody = {
          primary_image_url: imageUrl
        }
      }
      
      const updateResponse = await fetch(endpoint, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token}`
        },
        body: JSON.stringify(updateBody)
      })

      if (!updateResponse.ok) {
        const errorText = await updateResponse.text()
        throw new Error(`Failed to update post: ${errorText}`)
      }

      // Also update content_images table
      try {
        // Check if image record exists
        const { data: { session: session2 } } = await supabase.auth.getSession()
        const imagesCheck = await fetch(`${API_BASE_URL}/content/posts/${postId}`, {
          headers: {
            'Authorization': `Bearer ${session2?.access_token}`
          }
        })
        
        // Update or create content_images record
        const { error: imageUpdateError } = await supabase
          .from('content_images')
          .upsert({
            post_id: postId,
            image_url: imageUrl,
            image_prompt: 'Template edited image',
            is_approved: true,
            created_at: new Date().toISOString()
          }, {
            onConflict: 'post_id'
          })

        if (imageUpdateError) {
          console.warn('Failed to update content_images:', imageUpdateError)
          // Don't fail the entire operation if this fails
        }
      } catch (imgError) {
        console.warn('Error updating content_images:', imgError)
        // Don't fail the entire operation
      }

      showSuccess('Template saved successfully!')
      onSave && onSave(imageUrl)
      onClose()
    } catch (error) {
      showError('Error saving template: ' + error.message)
    } finally {
      setIsProcessing(false)
    }
  }

  const handleTemplateSelect = (template) => {
    setSelectedTemplate(template)
    setShowTemplateSelector(false)
    startTemplateEditing()
  }

  const handleCustomUpload = (file) => {
    setCustomTemplateFile(file)
    setShowTemplateSelector(false)
    startTemplateEditing()
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-4xl max-h-[90vh] overflow-y-auto m-4">
        {/* Header */}
        <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between z-10">
          <h2 className="text-xl font-bold text-gray-900">Edit Post Image</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          {currentStep === 1 && (
            <div className="space-y-4">
              <p className="text-gray-700">Choose how you'd like to edit your image:</p>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <button
                  onClick={() => setShowTemplateSelector(true)}
                  className="p-6 border-2 border-gray-200 rounded-lg hover:border-purple-400 hover:bg-purple-50 transition-all text-left"
                >
                  <Layers className="w-8 h-8 text-purple-600 mb-2" />
                  <h3 className="font-semibold text-gray-900 mb-1">Use Template</h3>
                  <p className="text-sm text-gray-600">Apply a pre-made template or upload your own</p>
                </button>

                <button
                  onClick={handleAddLogoClick}
                  className="p-6 border-2 border-gray-200 rounded-lg hover:border-purple-400 hover:bg-purple-50 transition-all text-left"
                >
                  <Palette className="w-8 h-8 text-purple-600 mb-2" />
                  <h3 className="font-semibold text-gray-900 mb-1">Add Logo</h3>
                  <p className="text-sm text-gray-600">Add your company logo to the image</p>
                </button>

                <button
                  onClick={() => {
                    // TODO: Implement manual instructions
                    showError('Manual instructions coming soon')
                  }}
                  className="p-6 border-2 border-gray-200 rounded-lg hover:border-purple-400 hover:bg-purple-50 transition-all text-left"
                >
                  <Wand2 className="w-8 h-8 text-purple-600 mb-2" />
                  <h3 className="font-semibold text-gray-900 mb-1">Give Instructions</h3>
                  <p className="text-sm text-gray-600">Describe how you want the image edited</p>
                </button>
              </div>
            </div>
          )}

          {currentStep === 2 && (
            <div className="space-y-4">
              {isProcessing ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-8 h-8 animate-spin text-purple-600" />
                  <span className="ml-3 text-gray-700">Processing template...</span>
                </div>
              ) : (
                <>
                  {finalTemplate && (
                    <div className="space-y-4">
                      <h3 className="text-lg font-semibold text-gray-900">Preview</h3>
                      <div className="border-2 border-gray-200 rounded-lg p-4">
                        <img
                          src={finalTemplate}
                          alt="Template preview"
                          className="max-w-full h-auto rounded"
                        />
                      </div>

                      <div className="space-y-2">
                        <label className="block text-sm font-medium text-gray-700">
                          Additional Instructions (optional)
                        </label>
                        <textarea
                          value={customInstructions}
                          onChange={(e) => setCustomInstructions(e.target.value)}
                          placeholder="Describe any additional changes you'd like..."
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                          rows={3}
                        />
                      </div>

                      <div className="flex gap-3">
                        <button
                          onClick={() => continueWorkflow('save')}
                          disabled={isProcessing}
                          className="flex-1 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                        >
                          <Save className="w-5 h-5" />
                          Save Changes
                        </button>
                        <button
                          onClick={() => continueWorkflow('restart')}
                          disabled={isProcessing}
                          className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                        >
                          <RotateCcw className="w-5 h-5" />
                          Start Over
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Template Selector Modal */}
      {showTemplateSelector && (
        <TemplateSelector
          isOpen={showTemplateSelector}
          onClose={() => setShowTemplateSelector(false)}
          onTemplateSelect={handleTemplateSelect}
          onCustomUpload={handleCustomUpload}
        />
      )}
      <ChatbotImageEditor
        isOpen={isLogoEditorOpen}
        onClose={() => setIsLogoEditorOpen(false)}
        postContent={logoEditorContext.content}
        inputImageUrl={logoEditorContext.imageUrl}
        onImageSaved={handleLogoImageSaved}
      />
    </div>
  )
}

export default ChatbotTemplateEditor

