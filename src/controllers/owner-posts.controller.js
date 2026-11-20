const mongoose = require('mongoose');

function getPostsCollection() {

  if (
    !mongoose.connection ||
    mongoose.connection.readyState !== 1
  ) {
    throw new Error('MongoDB chưa được kết nối');
  }

  return mongoose.connection.db.collection('posts');
}



// =====================================================
// OWNER ID
// =====================================================

function getOwnerId(request) {

  const user = request.user || {};

  const ownerId =
    user._id ||
    user.id;

  if (!ownerId) {
    throw new Error(
      'Không xác định được tài khoản owner'
    );
  }

  return String(ownerId);
}



// =====================================================
// GENERATE POST ID
// =====================================================

function generatePostId() {

  return `post_${Date.now()}`;
}



// =====================================================
// CREATE SLUG
// =====================================================

function createSlug(text) {

  if (!text) {
    return '';
  }

  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}



// =====================================================
// ESCAPE REGEX
// =====================================================

function escapeRegex(text) {

  return String(text || '')
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}



// =====================================================
// GET OWNER POSTS - PAGE
// =====================================================

async function getOwnerPosts(request, reply) {

  try {

    const ownerId =
      getOwnerId(request);

    const collection =
      getPostsCollection();


    const posts =
      await collection
        .find({
          author: ownerId
        })
        .sort({
          createdAt: -1
        })
        .toArray();


    return reply.view(
      'owner-posts.pug',
      {
        title: 'Quản lý bài viết - SportHub',

        // QUAN TRỌNG
        activePage: 'bai-dang',

        posts,

        user: request.user
      }
    );

  } catch (error) {

    request.log.error(error);

    return reply.code(500).send({
      success: false,
      message:
        error.message ||
        'Không thể tải danh sách bài viết'
    });
  }
}



// =====================================================
// GET OWNER POSTS - API
// =====================================================

async function getOwnerPostsApi(
  request,
  reply
) {

  try {

    const ownerId =
      getOwnerId(request);

    const collection =
      getPostsCollection();


    const {
      search = '',
      status = 'all'
    } = request.query || {};


    const filter = {
      author: ownerId
    };


    // -----------------------------
    // FILTER STATUS
    // -----------------------------

    if (
      status &&
      status !== 'all'
    ) {

      filter.status =
        status;
    }


    // -----------------------------
    // SEARCH
    // -----------------------------

    if (
      search.trim()
    ) {

      const keyword =
        escapeRegex(
          search.trim()
        );


      filter.$or = [

        {
          title: {
            $regex: keyword,
            $options: 'i'
          }
        },

        {
          slug: {
            $regex: keyword,
            $options: 'i'
          }
        },

        {
          summary: {
            $regex: keyword,
            $options: 'i'
          }
        }

      ];
    }


    const posts =
      await collection
        .find(filter)
        .sort({
          createdAt: -1
        })
        .toArray();


    return reply.send({

      success: true,

      data: posts

    });

  } catch (error) {

    request.log.error(error);

    return reply.code(500).send({

      success: false,

      message:
        error.message ||
        'Không thể tải bài viết'

    });
  }
}



// =====================================================
// SHOW CREATE PAGE
// =====================================================

async function showCreatePost(
  request,
  reply
) {

  return reply.view(
    'owner-post-create.pug',
    {

      title:
        'Tạo bài viết - SportHub',

      // QUAN TRỌNG
      activePage: 'bai-dang',

      user:
        request.user

    }
  );
}



// =====================================================
// CREATE POST
// =====================================================

async function createPost(
  request,
  reply
) {

  try {

    const ownerId =
      getOwnerId(request);

    const collection =
      getPostsCollection();

    const body =
      request.body || {};


    const title =
      String(
        body.title || ''
      ).trim();


    const thumbnail =
      String(
        body.thumbnail || ''
      ).trim();


    const summary =
      String(
        body.summary || ''
      ).trim();


    const content =
      String(
        body.content || ''
      ).trim();


    const status =
      String(
        body.status || 'draft'
      ).trim();


    // -----------------------------
    // VALIDATE TITLE
    // -----------------------------

    if (!title) {

      return reply.code(400).send({

        success: false,

        message:
          'Vui lòng nhập tiêu đề bài viết'

      });
    }


    if (
      title.length > 200
    ) {

      return reply.code(400).send({

        success: false,

        message:
          'Tiêu đề không được vượt quá 200 ký tự'

      });
    }


    // -----------------------------
    // VALIDATE CONTENT
    // -----------------------------

    if (!content) {

      return reply.code(400).send({

        success: false,

        message:
          'Vui lòng nhập nội dung bài viết'

      });
    }


    // -----------------------------
    // VALIDATE STATUS
    // -----------------------------

    if (
      !['draft', 'published']
        .includes(status)
    ) {

      return reply.code(400).send({

        success: false,

        message:
          'Trạng thái bài viết không hợp lệ'

      });
    }


    // -----------------------------
    // CREATE SLUG
    // -----------------------------

    const slug =
      createSlug(title);


    if (!slug) {

      return reply.code(400).send({

        success: false,

        message:
          'Không thể tạo slug từ tiêu đề'

      });
    }


    // -----------------------------
    // CHECK DUPLICATE SLUG
    // -----------------------------

    const existingPost =
      await collection.findOne({
        slug
      });


    let finalSlug =
      slug;


    if (existingPost) {

      finalSlug =
        `${slug}-${Date.now()}`;
    }


    // -----------------------------
    // CREATE DATE
    // -----------------------------

    const now =
      new Date();


    // -----------------------------
    // CREATE DOCUMENT
    // -----------------------------

    const post = {

      _id:
        generatePostId(),

      title,

      slug:
        finalSlug,

      thumbnail,

      summary,

      content,

      author:
        ownerId,

      status,

      views:
        0,

      createdAt:
        now,

      updatedAt:
        now

    };


    await collection.insertOne(
      post
    );


    return reply.code(201).send({

      success: true,

      message:
        'Tạo bài viết thành công',

      data:
        post

    });

  } catch (error) {

    request.log.error(error);

    return reply.code(500).send({

      success: false,

      message:
        error.message ||
        'Không thể tạo bài viết'

    });
  }
}



// =====================================================
// SHOW EDIT PAGE
// =====================================================

async function showEditPost(
  request,
  reply
) {

  try {

    const ownerId =
      getOwnerId(request);


    const postId =
      String(
        request.params.id
      );


    const collection =
      getPostsCollection();


    const post =
      await collection.findOne({

        _id:
          postId,

        author:
          ownerId

      });


    if (!post) {

      return reply.code(404).send({

        success: false,

        message:
          'Không tìm thấy bài viết'

      });
    }


    return reply.view(
      'owner-post-edit.pug',
      {

        title:
          'Chỉnh sửa bài viết - SportHub',

        // QUAN TRỌNG
        activePage:
          'bai-dang',

        post,

        user:
          request.user

      }
    );

  } catch (error) {

    request.log.error(error);

    return reply.code(500).send({

      success: false,

      message:
        error.message ||
        'Không thể tải bài viết'

    });
  }
}



// =====================================================
// UPDATE POST
// =====================================================

async function updatePost(
  request,
  reply
) {

  try {

    const ownerId =
      getOwnerId(request);


    const postId =
      String(
        request.params.id
      );


    const body =
      request.body || {};


    const collection =
      getPostsCollection();


    const title =
      String(
        body.title || ''
      ).trim();


    const thumbnail =
      String(
        body.thumbnail || ''
      ).trim();


    const summary =
      String(
        body.summary || ''
      ).trim();


    const content =
      String(
        body.content || ''
      ).trim();


    const status =
      String(
        body.status || 'draft'
      ).trim();


    // -----------------------------
    // VALIDATE
    // -----------------------------

    if (!title) {

      return reply.code(400).send({

        success: false,

        message:
          'Vui lòng nhập tiêu đề bài viết'

      });
    }


    if (
      title.length > 200
    ) {

      return reply.code(400).send({

        success: false,

        message:
          'Tiêu đề không được vượt quá 200 ký tự'

      });
    }


    if (!content) {

      return reply.code(400).send({

        success: false,

        message:
          'Vui lòng nhập nội dung bài viết'

      });
    }


    if (
      !['draft', 'published']
        .includes(status)
    ) {

      return reply.code(400).send({

        success: false,

        message:
          'Trạng thái bài viết không hợp lệ'

      });
    }


    // -----------------------------
    // CHECK EXISTING
    // -----------------------------

    const currentPost =
      await collection.findOne({

        _id:
          postId,

        author:
          ownerId

      });


    if (!currentPost) {

      return reply.code(404).send({

        success: false,

        message:
          'Không tìm thấy bài viết'

      });
    }


    // -----------------------------
    // CREATE NEW SLUG
    // -----------------------------

    const slug =
      createSlug(title);


    if (!slug) {

      return reply.code(400).send({

        success: false,

        message:
          'Không thể tạo slug từ tiêu đề'

      });
    }


    let finalSlug =
      slug;


    const duplicateSlug =
      await collection.findOne({

        slug,

        _id: {
          $ne: postId
        }

      });


    if (duplicateSlug) {

      finalSlug =
        `${slug}-${Date.now()}`;
    }


    // -----------------------------
    // UPDATE
    // -----------------------------

    const updatedAt =
      new Date();


    await collection.updateOne(

      {
        _id:
          postId,

        author:
          ownerId
      },

      {
        $set: {

          title,

          slug:
            finalSlug,

          thumbnail,

          summary,

          content,

          status,

          updatedAt

        }
      }
    );


    const updatedPost =
      await collection.findOne({

        _id:
          postId,

        author:
          ownerId

      });


    return reply.send({

      success: true,

      message:
        'Cập nhật bài viết thành công',

      data:
        updatedPost

    });

  } catch (error) {

    request.log.error(error);

    return reply.code(500).send({

      success: false,

      message:
        error.message ||
        'Không thể cập nhật bài viết'

    });
  }
}



// =====================================================
// GET DETAIL
// =====================================================

async function getPostDetail(
  request,
  reply
) {

  try {

    const ownerId =
      getOwnerId(request);


    const postId =
      String(
        request.params.id
      );


    const collection =
      getPostsCollection();


    const post =
      await collection.findOne({

        _id:
          postId,

        author:
          ownerId

      });


    if (!post) {

      return reply.code(404).send({

        success: false,

        message:
          'Không tìm thấy bài viết'

      });
    }


    return reply.send({

      success: true,

      data:
        post

    });

  } catch (error) {

    request.log.error(error);

    return reply.code(500).send({

      success: false,

      message:
        error.message ||
        'Không thể lấy chi tiết bài viết'

    });
  }
}



// =====================================================
// TOGGLE STATUS
// =====================================================

async function togglePostStatus(
  request,
  reply
) {

  try {

    const ownerId =
      getOwnerId(request);


    const postId =
      String(
        request.params.id
      );


    const body =
      request.body || {};


    const status =
      String(
        body.status || ''
      ).trim();


    if (
      !['draft', 'published']
        .includes(status)
    ) {

      return reply.code(400).send({

        success: false,

        message:
          'Trạng thái không hợp lệ'

      });
    }


    const collection =
      getPostsCollection();


    const result =
      await collection.updateOne(

        {

          _id:
            postId,

          author:
            ownerId

        },

        {

          $set: {

            status,

            updatedAt:
              new Date()

          }

        }
      );


    if (
      result.matchedCount === 0
    ) {

      return reply.code(404).send({

        success: false,

        message:
          'Không tìm thấy bài viết'

      });
    }


    return reply.send({

      success: true,

      message:
        status === 'published'
          ? 'Đã xuất bản bài viết'
          : 'Đã chuyển bài viết về bản nháp'

    });

  } catch (error) {

    request.log.error(error);

    return reply.code(500).send({

      success: false,

      message:
        error.message ||
        'Không thể cập nhật trạng thái'

    });
  }
}



// =====================================================
// DELETE POST
// =====================================================

async function deletePost(
  request,
  reply
) {

  try {

    const ownerId =
      getOwnerId(request);


    const postId =
      String(
        request.params.id
      );


    const collection =
      getPostsCollection();


    const result =
      await collection.deleteOne({

        _id:
          postId,

        author:
          ownerId

      });


    if (
      result.deletedCount === 0
    ) {

      return reply.code(404).send({

        success: false,

        message:
          'Không tìm thấy bài viết'

      });
    }


    return reply.send({

      success: true,

      message:
        'Xóa bài viết thành công'

    });

  } catch (error) {

    request.log.error(error);

    return reply.code(500).send({

      success: false,

      message:
        error.message ||
        'Không thể xóa bài viết'

    });
  }
}



// =====================================================
// EXPORT
// =====================================================

module.exports = {

  getOwnerPosts,

  getOwnerPostsApi,

  showCreatePost,

  createPost,

  showEditPost,

  updatePost,

  getPostDetail,

  togglePostStatus,

  deletePost

};