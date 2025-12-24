"""
Emily Editing Manager Tool
Handles editing operations for social media posts and blog content
"""

import logging
import os
from typing import Dict, Any, Optional, List
from datetime import datetime
from agents.emily import EditingManagerPayload
from supabase import create_client, Client

logger = logging.getLogger(__name__)

# Initialize Supabase client
supabase_url = os.getenv("SUPABASE_URL")
supabase_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("SUPABASE_ANON_KEY")
supabase: Client = create_client(supabase_url, supabase_key) if supabase_url and supabase_key else None

def _check_platform_connection(user_id: str, platform: str) -> bool:
    """Check if user has an active connection for the platform"""
    try:
        if not supabase:
            logger.warning("⚠️ Supabase client not available for connection check")
            return False
        
        # Normalize platform name
        platform_lower = platform.lower()
        logger.info(f"🔍 Checking connection for user {user_id}, platform: {platform_lower}")
        
        # Check platform_connections table (OAuth connections)
        oauth_result = supabase.table("platform_connections").select("*").eq(
            "user_id", user_id
        ).eq("platform", platform_lower).eq("is_active", True).execute()
        
        logger.info(f"📊 OAuth connections found: {len(oauth_result.data) if oauth_result.data else 0}")
        
        if oauth_result.data and len(oauth_result.data) > 0:
            # Check if connection status is active
            for conn in oauth_result.data:
                conn_status = conn.get("connection_status")
                logger.info(f"   Connection status: {conn_status}, is_active: {conn.get('is_active')}")
                if conn_status == "active" or not conn_status:
                    logger.info(f"✅ Found active OAuth connection for {platform_lower}")
                    return True
        
        # Also check social_media_connections table (token-based connections)
        token_result = supabase.table("social_media_connections").select("*").eq(
            "user_id", user_id
        ).eq("platform", platform_lower).eq("is_active", True).execute()
        
        logger.info(f"📊 Token connections found: {len(token_result.data) if token_result.data else 0}")
        
        if token_result.data and len(token_result.data) > 0:
            logger.info(f"✅ Found active token connection for {platform_lower}")
            return True
        
        logger.info(f"❌ No active connection found for {platform_lower}")
        return False
    except Exception as e:
        logger.error(f"Error checking platform connection: {e}", exc_info=True)
        return False

def _fetch_posts_for_editing(user_id: str, source: str, platform: str, status: str, date: Optional[datetime] = None) -> List[Dict[str, Any]]:
    """
    Fetch posts from content_posts or blog_posts table based on source, platform, and status.
    
    IMPORTANT: Date filters are NOT applied unless the user explicitly selects a date.
    Only filter by date if the 'date' parameter is provided.
    """
    try:
        if not supabase:
            logger.warning("⚠️ Supabase client not available for fetching posts")
            return []
        
        # For blogs, platform is always wordpress (can be None in call, but we'll use wordpress)
        if source == "blog" and not platform:
            platform = "wordpress"
            logger.info(f"🔍 Auto-set platform to 'wordpress' for blog source")
        
        logger.info(f"🔍 Fetching posts - user_id: {user_id}, source: {source}, platform: {platform}, status: {status}, date: {date}")
        
        # IMPORTANT: Do NOT apply date filters unless user explicitly selects a date
        # Date filtering will only be applied if 'date' parameter is provided
        if date:
            logger.info(f"📅 Date filter provided: {date} - will apply date filtering")
        else:
            logger.info(f"📅 No date filter - fetching posts without date restrictions")
        
        # Handle blog posts separately (they're in blog_posts table)
        if source == "blog":
            # Normalize status value (ensure lowercase for matching)
            status_value = status.lower().strip() if status else status
            logger.info(f"🔍 Normalized status value for blog: '{status_value}'")
            logger.info(f"📝 BLOG FETCHING - user_id: {user_id}, status: {status_value}")
            logger.info(f"📝 NOTE: Fetching blogs using ONLY user_id and status (platform filter removed)")
            
            # Query blog_posts table - ONLY use user_id and status (no platform filtering)
            query = supabase.table("blog_posts").select("*").eq("author_id", user_id)
            
            # Add status filter if provided
            if status_value:
                query = query.eq("status", status_value)
                logger.info(f"📝 Added status filter: {status_value}")
            else:
                logger.warning(f"⚠️ No status provided for blog fetch - fetching all statuses for this user")
            
            # Order by created_at descending and limit to 4
            query = query.order("created_at", desc=True).limit(4)
            
            logger.info(f"📝 Executing blog query...")
            response = query.execute()
            posts = response.data if response.data else []
            
            logger.info(f"✅ BLOG FETCH RESULT: Found {len(posts)} blog posts")
            if posts:
                logger.info(f"📋 Blog post IDs fetched:")
                for idx, post in enumerate(posts, 1):
                    logger.info(f"   {idx}. ID: {post.get('id')}, Title: '{post.get('title', 'Untitled')}', Status: {post.get('status')}")
                    # Log all image-related fields to debug
                    logger.info(f"      Image fields - featured_image: {post.get('featured_image')}, featured_image_url: {post.get('featured_image_url')}, image: {post.get('image')}, images: {post.get('images')}")
                    # Log all keys to see what fields are available
                    if idx == 1:  # Only log keys for first post to avoid spam
                        logger.info(f"      Available fields: {list(post.keys())}")
            else:
                logger.warning(f"⚠️ No blog posts found for user_id: {user_id}, status: {status_value}")
                # Try fetching without status to see if there are any blogs at all
                test_query = supabase.table("blog_posts").select("id, title, status").eq("author_id", user_id).limit(5)
                test_response = test_query.execute()
                test_posts = test_response.data if test_response.data else []
                logger.info(f"🔍 Test query (no status filter): Found {len(test_posts)} total blogs for this user")
                if test_posts:
                    logger.info(f"📋 Available blog statuses:")
                    for test_post in test_posts:
                        logger.info(f"   - ID: {test_post.get('id')}, Title: '{test_post.get('title', 'Untitled')}', Status: {test_post.get('status')}")
            
            # Format blog posts for display
            formatted_posts = []
            for post in posts:
                # Get featured_image and add to images array
                # Check multiple possible field names
                images = []
                featured_image = (
                    post.get("featured_image") or 
                    post.get("featured_image_url") or 
                    post.get("image") or 
                    post.get("thumbnail")
                )
                
                logger.info(f"🖼️ Blog post '{post.get('title', 'Untitled')}' (ID: {post.get('id')})")
                logger.info(f"   featured_image: {post.get('featured_image')}")
                logger.info(f"   featured_image_url: {post.get('featured_image_url')}")
                logger.info(f"   image: {post.get('image')}")
                logger.info(f"   thumbnail: {post.get('thumbnail')}")
                logger.info(f"   Selected image: {featured_image}")
                
                if featured_image:
                    # Ensure featured_image is a string and not empty
                    if isinstance(featured_image, str) and featured_image.strip():
                        images.append(featured_image)
                        logger.info(f"   ✅ Added image to images array: {featured_image[:50]}...")
                    else:
                        logger.warning(f"   ⚠️ Image is not a valid string: {type(featured_image)} - {featured_image}")
                else:
                    logger.warning(f"   ⚠️ No image found for blog post '{post.get('title', 'Untitled')}'")
                
                formatted_post = {
                    "id": post.get("id"),
                    "title": post.get("title", "Untitled"),
                    "content": post.get("content", "")[:100] + "..." if len(post.get("content", "")) > 100 else post.get("content", ""),
                    "platform": "wordpress",
                    "content_type": "blog",
                    "status": post.get("status"),
                    "hashtags": post.get("tags", []) or [],
                    "images": images,  # Include featured_image in images array
                    "created_at": post.get("created_at")
                }
                
                logger.info(f"   📦 Formatted post images array: {images} (length: {len(images)})")
                formatted_posts.append(formatted_post)
            
            logger.info(f"📊 FORMATTED BLOGS: {len(formatted_posts)} blogs formatted for display")
            # Log summary of images
            blogs_with_images = sum(1 for p in formatted_posts if p.get("images") and len(p.get("images", [])) > 0)
            logger.info(f"📊 Blogs with images: {blogs_with_images}/{len(formatted_posts)}")
            return formatted_posts
        else:
            # Handle social media posts (from created_content table)
            # created_content has user_id directly, no need for complex joins
            platform_value = platform[0] if isinstance(platform, list) else platform if platform else None

            # Normalize platform and status values (ensure lowercase for matching)
            if platform_value:
                platform_value = platform_value.lower().strip()
                logger.info(f"🔍 Normalized platform value: '{platform_value}'")

            status_value = status.lower().strip() if status else status
            logger.info(f"🔍 Normalized status value: '{status_value}'")

            # Map created_content status: "draft" -> "generated" for querying
            created_content_status = None
            if status_value:
                if status_value == "draft":
                    created_content_status = "generated"
                    logger.info(f"🔍 Mapped status 'draft' -> 'generated' for created_content query")
                else:
                    created_content_status = status_value
                logger.info(f"🔍 Using status filter: '{created_content_status}'")

            # Query created_content table (much simpler - direct user_id filter)
            try:
                logger.info(f"🔍 Querying created_content - user_id: {user_id}, platform: {platform_value}, status: {created_content_status}")
                query = supabase.table("created_content").select("*").eq("user_id", user_id)

                if platform_value:
                    query = query.eq("platform", platform_value)
                if created_content_status:
                    query = query.eq("status", created_content_status)

                query = query.order("created_at", desc=True).limit(4)
                response = query.execute()
                posts = response.data if response.data else []
                logger.info(f"✅ Found {len(posts)} created_content posts for user {user_id}")
            except Exception as e:
                logger.error(f"❌ Error querying created_content: {e}", exc_info=True)
                posts = []

            # Format social media posts for display
            formatted_posts = []
            for post in posts:
                # created_content.images is already an array
                images = post.get("images", [])
                if not isinstance(images, list):
                    images = [images] if images else []

                formatted_post = {
                    "id": post.get("id"),
                    "title": post.get("title", "Untitled"),
                    "content": post.get("content", "")[:100] + "..." if len(post.get("content", "")) > 100 else post.get("content", ""),
                    "platform": post.get("platform"),
                    "content_type": post.get("content_type"),  # created_content uses content_type
                    "status": post.get("status"),  # Map back: "generated" -> "draft" for display
                    "hashtags": post.get("hashtags", []) or [],
                    "images": images,
                    "created_at": post.get("created_at")
                }
                formatted_posts.append(formatted_post)
        
        logger.info(f"📊 Found {len(formatted_posts)} posts matching criteria")
        
        # Log titles of all fetched posts
        if formatted_posts:
            logger.info("📝 Titles of fetched posts:")
            for idx, post in enumerate(formatted_posts, 1):
                title = post.get("title", "Untitled")
                logger.info(f"   {idx}. {title}")
        else:
            logger.info("📝 No posts found to display titles")
        
        return formatted_posts
        
    except Exception as e:
        logger.error(f"Error fetching posts for editing: {e}", exc_info=True)
        return []

def execute_editing_operation(payload: EditingManagerPayload, user_id: str) -> Dict[str, Any]:
    """
    Execute editing operation based on the payload
    
    Args:
        payload: EditingManagerPayload with editing details
        user_id: User ID for the request
        
    Returns:
        Dict with success, data, clarifying_question, or error
    """
    try:
        # Validate required fields (these should already be validated in handler, but double-check)
        if not payload.source:
            return {
                "success": False,
                "clarifying_question": "What type of content would you like to edit? (social_media or blog)"
            }
        
        if not payload.platform:
            return {
                "success": False,
                "clarifying_question": "Which platform is this content on?"
            }
        
        if not payload.status:
            return {
                "success": False,
                "clarifying_question": "What's the current status of this content? (draft or scheduled)"
            }
        
        # NOTE: edit_task is NOT required here - it will be set when user clicks "Edit Image" or "Edit Caption" in the modal
        # We fetch and display posts first, then user selects what to edit by clicking buttons in the modal
        # Only require edit_task if we're actually performing an edit operation (when post_id is provided)
        # If edit_task is missing but we have all other fields, we should fetch posts for display, not ask for edit_task
        
        # If edit_task is missing and we don't have post_id, we should fetch posts for display
        # The edit_task will be determined when user clicks a post and selects edit option in modal
        if not payload.edit_task and not payload.post_id:
            # We have source, platform, and status - fetch posts for display
            # Don't ask for edit_task - let user select it in the modal
            logger.info("ℹ️ edit_task not set - will fetch posts for display, user will select edit option in modal")
        
        # Removed post_id requirement - we'll fetch by platform and status
        
        # Get the first platform if it's a list
        platform = payload.platform[0] if isinstance(payload.platform, list) else payload.platform
        logger.info(f"🔍 Checking connection for platform: {platform}, source: {payload.source}, user_id: {user_id}")
        
        # Check if platform is connected (only for social_media, not blog)
        if payload.source == "social_media":
            is_connected = _check_platform_connection(user_id, platform)
            logger.info(f"🔗 Connection check result for {platform}: {is_connected}")
            if not is_connected:
                platform_display = platform.capitalize()
                connection_message = f"You need to connect your {platform_display} account to edit posts. Please connect your {platform_display} account first."
                logger.info(f"⚠️ Connection required for {platform}. Returning connection requirement message.")
                return {
                    "success": False,
                    "needs_connection": True,
                    "platform": platform,
                    "message": connection_message,
                    "connection_required": True
                }
        
        # Route to appropriate handler based on source
        # If edit_task is missing, the handlers will fetch posts for display
        if payload.source == "social_media":
            return _handle_social_media_edit(payload, user_id, platform)
        elif payload.source == "blog":
            return _handle_blog_edit(payload, user_id, platform)
        else:
            return {
                "success": False,
                "error": f"Unknown source type: {payload.source}"
            }
            
    except Exception as e:
        logger.error(f"Error in execute_editing_operation: {e}", exc_info=True)
        return {
            "success": False,
            "error": str(e)
        }

def _handle_social_media_edit(payload: EditingManagerPayload, user_id: str, platform: str) -> Dict[str, Any]:
    """Handle editing social media posts"""
    try:
        # Fetch the post from database
        if not supabase:
            return {
                "success": False,
                "error": "Database connection not available"
            }
        
        # If edit_task is missing, fetch multiple posts for display (user will select edit option in modal)
        if not payload.edit_task:
            logger.info("ℹ️ edit_task not set - fetching posts for display")
            platform_value = platform.lower() if platform else None
            status_value = payload.status.lower() if payload.status else None
            
            if not platform_value or not status_value:
                return {
                    "success": False,
                    "error": "Platform and status are required to fetch posts."
                }
            
            # Fetch multiple posts for display
            available_posts = _fetch_posts_for_editing(user_id, "social_media", platform_value, status_value)
            
            if not available_posts or len(available_posts) == 0:
                return {
                    "success": False,
                    "error": f"No {status_value} posts found for {platform_value} platform."
                }
            
            # Return posts for display - user will select edit option in modal
            return {
                "success": True,
                "data": {
                    "available_posts": available_posts,
                    "message": f"I found {len(available_posts)} post(s) for you to edit. Click on any post to select what you'd like to edit."
                }
            }
        
        # Check if post_id is provided - if so, fetch that specific post
        if payload.post_id:
            logger.info(f"🔍 Fetching post by ID from created_content - post_id: {payload.post_id}, user_id: {user_id}")

            # Fetch from created_content table only
            created_content_query = supabase.table("created_content").select("*").eq("id", payload.post_id).eq("user_id", user_id)
            created_content_response = created_content_query.execute()

            if not created_content_response.data or len(created_content_response.data) == 0:
                logger.warning(f"⚠️ Post not found in created_content table - post_id: {payload.post_id}, user_id: {user_id}")
                return {
                    "success": False,
                    "error": f"Post with ID {payload.post_id} not found in created_content table, or you don't have permission to edit it."
                }

            logger.info(f"✅ Found post in created_content table")
            post_data_raw = created_content_response.data[0]

            # Convert created_content format to match content_posts format for compatibility
            images = post_data_raw.get("images", [])
            if not isinstance(images, list):
                images = [images] if images else []

            # Map created_content to content_posts format
            post_data = {
                "id": post_data_raw.get("id"),
                "platform": post_data_raw.get("platform", ""),
                "title": post_data_raw.get("title", ""),
                "content": post_data_raw.get("content", ""),
                "hashtags": post_data_raw.get("hashtags", []),
                "status": post_data_raw.get("status", "generated"),  # Keep as "generated" for now
                "post_type": post_data_raw.get("content_type", "post"),  # Map content_type to post_type
                "primary_image_url": images[0] if images else None,
                "images": images,
                "content_images": [],
                "created_at": post_data_raw.get("created_at"),
                "metadata": post_data_raw.get("metadata", {})
            }
        else:
            # Extract platform and status from payload
            platform_value = platform.lower() if platform else None
            status_value = payload.status.lower() if payload.status else None

            if not platform_value or not status_value:
                return {
                    "success": False,
                    "error": "Platform and status are required to fetch the post."
                }

            logger.info(f"🔍 Fetching post - user_id: {user_id}, platform: {platform_value}, status: {status_value}")

            # Map status: "draft" -> "generated" for created_content table
            created_content_status = None
            if status_value == "draft":
                created_content_status = "generated"
                logger.info(f"🔍 Mapped status 'draft' -> 'generated' for created_content query")
            else:
                created_content_status = status_value

            # Fetch from created_content table only
            logger.info(f"🔍 Fetching post from created_content - user_id: {user_id}, platform: {platform_value}, status: {created_content_status}")
            created_content_query = supabase.table("created_content").select("*").eq("user_id", user_id).eq("platform", platform_value)
            if created_content_status:
                created_content_query = created_content_query.eq("status", created_content_status)
            created_content_query = created_content_query.order("created_at", desc=True).limit(1)
            created_content_response = created_content_query.execute()

            if not created_content_response.data or len(created_content_response.data) == 0:
                logger.warning(f"⚠️ Post not found in created_content table - user_id: {user_id}, platform: {platform_value}, status: {created_content_status}")
                # Try to find posts without status filter to see what statuses exist
                status_test_query = supabase.table("created_content").select("*").eq("user_id", user_id).eq("platform", platform_value).limit(5)
                status_test_response = status_test_query.execute()
                if status_test_response.data:
                    statuses = [post.get('status') for post in status_test_response.data]
                    logger.info(f"🔍 Found posts for platform '{platform_value}' with statuses: {list(set(statuses))}")
                else:
                    logger.info(f"🔍 No posts found for platform '{platform_value}' at all")

                return {
                    "success": False,
                    "error": f"No {status_value} post found for {platform_value} platform."
                }

            post_data_raw = created_content_response.data[0]

            # Convert created_content format to match content_posts format
            images = post_data_raw.get("images", [])
            if not isinstance(images, list):
                images = [images] if images else []

            # Map created_content to content_posts format
            post_data = {
                "id": post_data_raw.get("id"),
                "platform": post_data_raw.get("platform", ""),
                "title": post_data_raw.get("title", ""),
                "content": post_data_raw.get("content", ""),
                "hashtags": post_data_raw.get("hashtags", []),
                "status": post_data_raw.get("status", "generated"),
                "post_type": post_data_raw.get("content_type", "post"),
                "primary_image_url": images[0] if images else None,
                "images": images,
                "content_images": [],
                "created_at": post_data_raw.get("created_at"),
                "metadata": post_data_raw.get("metadata", {})
            }
        
        # Log the fetched post title in terminal
        post_title = post_data.get("title", "Untitled")
        logger.info(f"📝 Fetched post from database:")
        logger.info(f"   Title: {post_title}")
        logger.info(f"   Platform: {post_data.get('platform', 'N/A')}")
        logger.info(f"   Status: {post_data.get('status', 'N/A')}")
        logger.info(f"   Post ID: {post_data.get('id', 'N/A')}")
        
        # Extract structured content data using correct column names from content_posts table
        # Column names: platform, title, content (for caption), status
        post_platform = post_data.get("platform", "")
        title = post_data.get("title", "")
        content = post_data.get("content", "")  # This is the caption/content
        hashtags = post_data.get("hashtags", []) or []
        post_status = post_data.get("status", "")
        post_id = post_data.get("id", "")
        
        # Get images from created_content.images (already an array)
        images = post_data.get("images", [])
        if not isinstance(images, list):
            images = [images] if images else []

        # created_content doesn't have content_images, so no need for additional image fetching
        logger.info(f"📸 Total {len(images)} image(s) found for post:")
        for idx, img_url in enumerate(images, 1):
            logger.info(f"   Image {idx}: {img_url}")
        
        logger.info(f"📸 Total {len(images)} image(s) found for post:")
        for idx, img_url in enumerate(images, 1):
            logger.info(f"   Image {idx}: {img_url}")
        
        # Based on edit_task, prepare the edit operation
        edit_message = ""
        if payload.edit_task == "image":
            edit_message = f"I'll help you change the image for your {platform} post. Please provide the new image or tell me what you'd like the new image to show."
        elif payload.edit_task == "caption":
            edit_message = f"I'll help you edit the caption for your {platform} post. The current caption is: '{content[:100]}...'. What would you like to change it to?"
        elif payload.edit_task == "blog":
            edit_message = f"I'll help you edit the blog content for your {platform} post. What changes would you like to make?"
        else:
            edit_message = f"I'll help you edit your {platform} post."

        # Map status back from created_content format for display: "generated" -> "draft"
        display_status = post_status
        if post_status == "generated":
            display_status = "draft"

        # Return structured data with post information
        # Include all payload data (platform, title, content, status) - status reflects the payload status
        result_data = {
            "platform": post_platform,  # From table column
            "title": title,  # From table column
            "content": content,  # From table column (caption)
            "hashtags": hashtags,
            "images": images,
            "status": display_status,  # Map back from created_content format for display
            "content_type": post_data.get("post_type", ""),  # Use post_type instead of content_type
            "post_id": post_id,  # Include post ID for reference
            "edit_task": payload.edit_task,
            "message": edit_message
        }
        
        # If edit_task is "image" and post_id is present, flag that template editor should be used
        if payload.edit_task == "image" and post_id:
            result_data["needs_template_editor"] = True
            result_data["current_image_url"] = images[0] if images else None
            result_data["current_content"] = content
        
        return {
            "success": True,
            "data": result_data
        }
        
    except Exception as e:
        logger.error(f"Error editing social media post: {e}", exc_info=True)
        return {
            "success": False,
            "error": f"Failed to edit post: {str(e)}"
        }

def _handle_blog_edit(payload: EditingManagerPayload, user_id: str, platform: str) -> Dict[str, Any]:
    """Handle editing blog posts"""
    try:
        # Fetch the blog post from database
        if not supabase:
            return {
                "success": False,
                "error": "Database connection not available"
            }
        
        # Query blog_posts table (blog posts are stored separately)
        query = supabase.table("blog_posts").select("*").eq("id", payload.post_id).eq("author_id", user_id)
        
        # Filter by status if needed
        if payload.status:
            query = query.eq("status", payload.status)
        
        response = query.execute()
        
        if not response.data or len(response.data) == 0:
            return {
                "success": False,
                "error": f"Blog post with ID {payload.post_id} not found or you don't have permission to edit it."
            }
        
        blog_data = response.data[0]
        
        # Extract structured content data (similar to content generation)
        title = blog_data.get("title", "")
        content = blog_data.get("content", "")
        hashtags = blog_data.get("tags", []) or []  # Blog posts use "tags" not "hashtags"
        images = []  # Blog posts might have featured_image but not in images array
        featured_image = blog_data.get("featured_image")
        if featured_image:
            images = [featured_image]
        
        # Ensure images is always a list
        if not isinstance(images, list):
            images = [images] if images else []
        # Filter out any None or empty values
        images = [img for img in images if img and isinstance(img, str) and len(img) > 0]
        
        # Based on edit_task, prepare the edit operation
        edit_message = ""
        if payload.edit_task == "image":
            edit_message = f"I'll help you change the image for your blog post (ID: {payload.post_id}). Please provide the new image or tell me what you'd like the new image to show."
        elif payload.edit_task == "blog":
            edit_message = f"I'll help you edit the content for your blog post (ID: {payload.post_id}). The current content is: '{content[:100]}...'. What would you like to change?"
        elif payload.edit_task == "caption":
            edit_message = f"I'll help you edit the title/caption for your blog post (ID: {payload.post_id}). The current title is: '{title}'. What would you like to change it to?"
        else:
            edit_message = f"I'll help you edit your blog post (ID: {payload.post_id})."
        
        # TODO: Implement actual editing logic
        # - Update the blog post in database
        # - Handle image upload/replacement if edit_task is "image"
        # - Update content if edit_task is "blog"
        # - Update title if edit_task is "caption"
        # - Update scheduled date if date is provided
        
        # Return structured data similar to content generation
        return {
            "success": True,
            "data": {
                "title": title,
                "content": content,
                "hashtags": hashtags,
                "images": images,
                "platform": platform,
                "content_type": "blog",
                "post_id": payload.post_id,
                "edit_task": payload.edit_task,
                "status": blog_data.get("status", ""),
                "message": edit_message
            }
        }
        
    except Exception as e:
        logger.error(f"Error editing blog post: {e}", exc_info=True)
        return {
            "success": False,
            "error": f"Failed to edit blog post: {str(e)}"
        }

