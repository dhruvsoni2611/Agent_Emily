-- SQL Functions and Helpers for featured_image_url in blog_posts table
-- Bucket: "blog image" (with space)
-- Project ref: yibrsxythicjzshqhqxf
-- URL Pattern: https://yibrsxythicjzshqhqxf.supabase.co/storage/v1/object/public/blog%20image/{blog_id}/{filename}

-- Function to generate featured_image_url from blog_id and filename
CREATE OR REPLACE FUNCTION generate_blog_featured_image_url(
    p_blog_id UUID,
    p_filename TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_bucket_name TEXT := 'blog image';
    v_project_ref TEXT := 'yibrsxythicjzshqhqxf';
    v_url TEXT;
BEGIN
    -- Construct the Supabase storage public URL
    -- Format: https://{project_ref}.supabase.co/storage/v1/object/public/{bucket_name}/{blog_id}/{filename}
    -- Note: Bucket name with space needs to be URL encoded as %20
    v_url := format(
        'https://%s.supabase.co/storage/v1/object/public/%s/%s/%s',
        v_project_ref,
        replace(v_bucket_name, ' ', '%20'), -- URL encode space as %20
        p_blog_id,
        p_filename
    );
    
    RETURN v_url;
END;
$$;

-- Function to update featured_image_url for a blog post
CREATE OR REPLACE FUNCTION update_blog_featured_image_url(
    p_blog_id UUID,
    p_filename TEXT
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_image_url TEXT;
BEGIN
    -- Generate the URL
    v_image_url := generate_blog_featured_image_url(p_blog_id, p_filename);
    
    -- Update the blog post
    UPDATE blog_posts
    SET 
        featured_image_url = v_image_url,
        updated_at = NOW()
    WHERE id = p_blog_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Blog post with id % not found', p_blog_id;
    END IF;
END;
$$;

-- Example usage:
-- SELECT update_blog_featured_image_url('your-blog-id-here'::UUID, 'image-uuid.png');
-- 
-- Or directly generate URL:
-- SELECT generate_blog_featured_image_url('your-blog-id-here'::UUID, 'image-uuid.png');
--
-- Or update manually:
-- UPDATE blog_posts 
-- SET featured_image_url = generate_blog_featured_image_url(id, 'your-filename.png')
-- WHERE id = 'your-blog-id-here'::UUID;

-- Helper function to extract filename from existing featured_image_url
CREATE OR REPLACE FUNCTION extract_filename_from_image_url(p_url TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_filename TEXT;
BEGIN
    IF p_url IS NULL OR p_url = '' THEN
        RETURN NULL;
    END IF;
    
    -- Extract filename from URL
    -- Pattern: .../blog%20image/{blog_id}/{filename}
    v_filename := substring(p_url from 'blog%20image/[^/]+/(.+)$');
    
    -- If pattern didn't match, try alternative pattern
    IF v_filename IS NULL THEN
        v_filename := substring(p_url from '/([^/]+)$');
    END IF;
    
    RETURN v_filename;
END;
$$;

-- Function to get all blog posts with their featured image URLs
-- This can be used to verify or list all posts with images
CREATE OR REPLACE FUNCTION get_blog_posts_with_images()
RETURNS TABLE (
    id UUID,
    title VARCHAR(500),
    slug VARCHAR(500),
    featured_image_url TEXT,
    has_image BOOLEAN
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        bp.id,
        bp.title,
        bp.slug,
        bp.featured_image_url,
        (bp.featured_image_url IS NOT NULL AND bp.featured_image_url != '') AS has_image
    FROM blog_posts bp
    ORDER BY bp.created_at DESC;
END;
$$;

-- View to easily query blog posts with featured images
CREATE OR REPLACE VIEW blog_posts_with_featured_images AS
SELECT 
    bp.id,
    bp.title,
    bp.slug,
    bp.status,
    bp.featured_image_url,
    CASE 
        WHEN bp.featured_image_url IS NOT NULL AND bp.featured_image_url != '' 
        THEN TRUE 
        ELSE FALSE 
    END AS has_featured_image,
    bp.created_at,
    bp.updated_at
FROM blog_posts bp;

-- Grant permissions (adjust as needed for your RLS policies)
-- GRANT SELECT ON blog_posts_with_featured_images TO authenticated;
-- GRANT EXECUTE ON FUNCTION generate_blog_featured_image_url TO authenticated;
-- GRANT EXECUTE ON FUNCTION update_blog_featured_image_url TO authenticated;
-- GRANT EXECUTE ON FUNCTION get_blog_posts_with_images TO authenticated;

-- ============================================================================
-- MIGRATION SCRIPT: Populate featured_image_url from metadata
-- ============================================================================
-- This script populates featured_image_url for existing blog_posts that have
-- featured images stored in metadata but NULL in featured_image_url column
-- NOTE: Only copies actual URLs, skips base64 data (data:image/...) which is too large

-- Step 1: Update featured_image_url from metadata.featured_image if it's a URL (not base64)
-- Only copy values that start with http:// or https:// (actual URLs)
-- Skip base64 data (data:image/...) as it's too large and should be uploaded to storage first
UPDATE blog_posts
SET 
    featured_image_url = (metadata->>'featured_image')::TEXT,
    updated_at = NOW()
WHERE 
    featured_image_url IS NULL
    AND metadata IS NOT NULL
    AND metadata::TEXT != '{}'
    AND metadata->>'featured_image' IS NOT NULL
    AND (metadata->>'featured_image')::TEXT != ''
    -- Only copy if it's a URL (starts with http:// or https://)
    -- Skip base64 data (data:image/...) which is too large for indexes
    AND (metadata->>'featured_image')::TEXT LIKE 'http%';

-- Step 2: Also check if there are images in storage that can be linked
-- Note: This requires knowing the filename. If you have images in storage
-- with pattern {blog_id}/{filename}, you can use this function to populate them.
-- 
-- Example: If you know a blog post has an image file named "abc123.png" in storage:
-- SELECT update_blog_featured_image_url('your-blog-id'::UUID, 'abc123.png');

-- ============================================================================
-- TRIGGER: Auto-update featured_image_url when metadata.featured_image changes
-- ============================================================================
-- This trigger automatically updates featured_image_url when featured_image
-- is added to metadata

CREATE OR REPLACE FUNCTION sync_featured_image_url_from_metadata()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_featured_image_url TEXT;
BEGIN
    -- Check if metadata.featured_image exists and is different from featured_image_url
    IF NEW.metadata IS NOT NULL 
       AND NEW.metadata::TEXT != '{}'
       AND NEW.metadata->>'featured_image' IS NOT NULL
       AND (NEW.metadata->>'featured_image')::TEXT != '' THEN
        
        v_featured_image_url := (NEW.metadata->>'featured_image')::TEXT;
        
        -- Only update if it's a URL (starts with http:// or https://)
        -- Skip base64 data (data:image/...) which is too large for indexes
        IF v_featured_image_url LIKE 'http%' THEN
            -- Only update if featured_image_url is NULL or different
            IF NEW.featured_image_url IS NULL OR NEW.featured_image_url != v_featured_image_url THEN
                NEW.featured_image_url := v_featured_image_url;
            END IF;
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;

-- Create trigger on INSERT and UPDATE
DROP TRIGGER IF EXISTS trigger_sync_featured_image_url ON blog_posts;
CREATE TRIGGER trigger_sync_featured_image_url
    BEFORE INSERT OR UPDATE ON blog_posts
    FOR EACH ROW
    EXECUTE FUNCTION sync_featured_image_url_from_metadata();

-- ============================================================================
-- QUICK UPDATE QUERIES
-- ============================================================================

-- Query 1: See how many posts have featured_image in metadata but NULL in featured_image_url
-- SELECT 
--     COUNT(*) as posts_with_metadata_image,
--     COUNT(CASE WHEN featured_image_url IS NOT NULL THEN 1 END) as posts_with_url
-- FROM blog_posts
-- WHERE metadata->>'featured_image' IS NOT NULL;

-- Query 2: List all posts that need featured_image_url populated
-- SELECT 
--     id,
--     title,
--     slug,
--     metadata->>'featured_image' as metadata_image_url,
--     featured_image_url
-- FROM blog_posts
-- WHERE 
--     metadata->>'featured_image' IS NOT NULL
--     AND (featured_image_url IS NULL OR featured_image_url = '');

-- Query 3: Manually update a specific post's featured_image_url
-- UPDATE blog_posts
-- SET featured_image_url = generate_blog_featured_image_url(id, 'your-filename.png')
-- WHERE id = 'your-blog-id-here'::UUID;

-- Query 4: Update all posts that have metadata.featured_image but NULL featured_image_url
-- (Only updates URLs, skips base64 data)
-- UPDATE blog_posts
-- SET 
--     featured_image_url = (metadata->>'featured_image')::TEXT,
--     updated_at = NOW()
-- WHERE 
--     featured_image_url IS NULL
--     AND metadata->>'featured_image' IS NOT NULL
--     AND (metadata->>'featured_image')::TEXT != ''
--     AND (metadata->>'featured_image')::TEXT LIKE 'http%';

-- Query 5: Check how many posts have base64 data that needs to be uploaded to storage
-- SELECT 
--     COUNT(*) as posts_with_base64_images,
--     COUNT(CASE WHEN (metadata->>'featured_image')::TEXT LIKE 'data:image%' THEN 1 END) as base64_count
-- FROM blog_posts
-- WHERE metadata->>'featured_image' IS NOT NULL
--   AND (metadata->>'featured_image')::TEXT LIKE 'data:image%';

