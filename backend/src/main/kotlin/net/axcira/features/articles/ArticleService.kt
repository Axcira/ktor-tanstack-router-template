package net.axcira.features.articles

import kotlinx.serialization.Serializable
import net.axcira.*
import net.axcira.db.*
import net.axcira.db.Articles.title
import net.axcira.features.masters.RequestConflictException
import net.axcira.features.masters.TAG_NAME_TAKEN
import net.axcira.features.masters.TAG_SORT_KEY_CONFLICT
import net.axcira.features.masters.collateC
import net.axcira.features.masters.isUniqueViolation
import net.axcira.features.masters.nextFractionalKey
import net.axcira.features.masters.nowUtc
import net.axcira.plugins.*
import org.jetbrains.exposed.v1.core.*
import org.jetbrains.exposed.v1.exceptions.ExposedSQLException
import org.jetbrains.exposed.v1.jdbc.*
import org.slf4j.LoggerFactory

@Serializable
data class CreateArticleInput(
    val title: String,
    val description: String,
    val body: String,
    val tagList: List<String>,
)

@Serializable
data class UpdateArticleInput(
    val title: Optional<String> = Optional.None,
    val description: Optional<String> = Optional.None,
    val body: Optional<String> = Optional.None,
    val tagList: Optional<List<String>> = Optional.None,
)

@Serializable
data class TagDTO(
    val id: UInt,
    val name: String,
)

@Serializable
data class ArticleDTO(
    val id: UInt,
    val userId: UInt,
    val title: String,
    val description: String,
    val body: String,
    val tagList: List<TagDTO>,
)

private fun upsertTags(tags: List<String>) =
    run {
        val existingTags = Tags.selectAll().where { Tags.name inList tags }.toList()
        val existingNames = existingTags.map { it[Tags.name] }.toSet()
        val newTags = tags.distinct().filter { it !in existingNames }
        val now = nowUtc()
        var previous =
            Tags
                .select(Tags.sortKey)
                .orderBy(collateC(Tags.sortKey) to SortOrder.DESC)
                .limit(1)
                .firstOrNull()
                ?.get(Tags.sortKey)
        val generatedTags =
            Tags
                .batchInsert(newTags) { name ->
                    val key = nextFractionalKey(previous)
                    previous = key
                    this[Tags.name] = name
                    this[Tags.sortKey] = key
                    this[Tags.isActive] = true
                    this[Tags.createdAt] = now
                    this[Tags.updatedAt] = now
                }.map { TagDTO(it[Tags.id].value, it[Tags.name]) }
        listOf(existingTags.map { TagDTO(it[Tags.id].value, it[Tags.name]) }, generatedTags).flatten()
    }

class ArticleService(
    val database: Database,
) {
    private val log = LoggerFactory.getLogger(ArticleService::class.java)

    suspend fun get(pagination: Pagination): List<ArticleDTO> =
        database.dbQuery {
            val articles = Articles.selectAll().paginate(pagination).toList()
            val tagsByArticle =
                (ArticleTags innerJoin Tags)
                    .selectAll()
                    .where { ArticleTags.articleId inList articles.map { it[Articles.id] } }
                    .groupBy({ it[ArticleTags.articleId].value }, { TagDTO(it[Tags.id].value, it[Tags.name]) })

            articles.map { row ->
                ArticleDTO(
                    row[Articles.id].value,
                    row[Articles.userId].value,
                    row[title],
                    row[Articles.description],
                    row[Articles.body],
                    tagsByArticle[row[Articles.id].value] ?: emptyList(),
                )
            }
        }

    suspend fun getById(id: UInt) =
        database.dbQuery {
            val article = Articles.selectAll().where { Articles.id eq id }.singleOrNull() ?: return@dbQuery null
            val tags =
                (ArticleTags innerJoin Tags)
                    .selectAll()
                    .where {
                        ArticleTags.articleId eq id
                    }.map { TagDTO(it[Tags.id].value, it[Tags.name]) }
            ArticleDTO(
                article[Articles.id].value,
                article[Articles.userId].value,
                article[title],
                article[Articles.description],
                article[Articles.body],
                tags,
            )
        }

    suspend fun create(
        article: CreateArticleInput,
        userId: UInt,
    ): ArticleDTO =
        database.writeArticle {
            val createdArticle =
                Articles
                    .insertReturning {
                        it[title] = article.title
                        it[description] = article.description
                        it[body] = article.body
                        it[Articles.userId] = userId
                    }.single()
            val articleId = createdArticle[Articles.id].value
            val tags: List<TagDTO>
            if (article.tagList.isNotEmpty()) {
                val tagIds = upsertTags(article.tagList)
                ArticleTags.batchInsert(tagIds) { tagId ->
                    this[ArticleTags.articleId] = articleId
                    this[ArticleTags.tagId] = tagId.id
                }
                tags = tagIds
            } else {
                tags = emptyList()
            }
            ArticleDTO(
                articleId, createdArticle[Articles.userId].value, article.title, article.description, article.body, tags,
            ).also {
                log.info("Article created: id=$articleId, title=\"${article.title}\"")
            }
        }

    suspend fun update(
        id: UInt,
        article: UpdateArticleInput,
    ): UpdateResult<ArticleDTO> =
        database.writeArticle {
            val (title, description, body, tagList) = article
            if (arrayOf(title, description, body, tagList).all { it is Optional.None }) return@writeArticle UpdateResult.NotModified
            // タグを書き込む前に記事の存在を確かめ、行をロックして並行する削除を待たせる。
            // 先にタグを書くと、存在しない記事 ID で外部キー違反の例外になる。
            val missing =
                Articles
                    .selectAll()
                    .where { Articles.id eq id }
                    .forUpdate()
                    .empty()
            if (missing) return@writeArticle UpdateResult.NotFound
            val resultTags =
                tagList.getOrNull()?.let { tags ->
                    val currentTags =
                        (ArticleTags innerJoin Tags)
                            .selectAll()
                            .where { ArticleTags.articleId eq id }
                            .map { TagDTO(it[ArticleTags.tagId].value, it[Tags.name]) }
                    val newTags = upsertTags(tags)

                    val tagsToRemove = currentTags - newTags.toSet()
                    val tagsToAdd = newTags - currentTags.toSet()

                    ArticleTags.deleteWhere { ArticleTags.articleId eq id and (ArticleTags.tagId inList tagsToRemove.map { it.id }) }
                    ArticleTags.batchInsert(tagsToAdd) { tagId ->
                        this[ArticleTags.articleId] = id
                        this[ArticleTags.tagId] = tagId.id
                    }
                    newTags
                } ?: (ArticleTags innerJoin Tags).selectAll().where { ArticleTags.articleId eq id }.map {
                    TagDTO(it[ArticleTags.tagId].value, it[Tags.name])
                }

            if (arrayOf(title, description, body).all { it is Optional.None }) {
                // Query the article to return
                return@writeArticle Articles.selectAll().where { Articles.id eq id }.singleOrNull()?.let {
                    UpdateResult.Success(
                        ArticleDTO(
                            it[Articles.id].value,
                            it[Articles.userId].value,
                            it[Articles.title],
                            it[Articles.description],
                            it[Articles.body],
                            resultTags,
                        ),
                    )
                } ?: return@writeArticle UpdateResult.NotFound
            }

            return@writeArticle Articles
                .updateReturning(where = { Articles.id eq id }) {
                    if (title is Optional.Present) it[Articles.title] = title.value
                    if (description is Optional.Present) it[Articles.description] = description.value
                    if (body is Optional.Present) it[Articles.body] = body.value
                }.singleOrNull()
                ?.let {
                    UpdateResult.Success(
                        ArticleDTO(
                            it[Articles.id].value,
                            it[Articles.userId].value,
                            it[Articles.title],
                            it[Articles.description],
                            it[Articles.body],
                            resultTags,
                        ),
                    )
                } ?: UpdateResult.NotFound
        }

    suspend fun delete(id: UInt) {
        database.dbQuery {
            ArticleTags.deleteWhere { ArticleTags.articleId eq id }
            Articles.deleteWhere { Articles.id eq id }
        }
        log.info("Article deleted: id=$id")
    }
}

/**
 * 記事の書き込みで起きた一意制約違反を、違反した制約ごとに利用者向けの競合エラーへ変換する。
 * タグ名の重複は [TAG_NAME_TAKEN]、並び順キーの衝突（タグの同時作成）は [TAG_SORT_KEY_CONFLICT] とし、
 * それ以外の一意制約違反は想定外としてそのまま投げ直す。
 */
private suspend fun <T> Database.writeArticle(block: suspend Database.() -> T): T =
    try {
        dbQuery(block)
    } catch (e: ExposedSQLException) {
        if (!e.isUniqueViolation()) throw e
        val message = e.message.orEmpty()
        when {
            message.contains(TAGS_SORT_KEY_CONSTRAINT) -> throw RequestConflictException(TAG_SORT_KEY_CONFLICT)
            message.contains(TAGS_NAME_CONSTRAINT) -> throw RequestConflictException(TAG_NAME_TAKEN)
            else -> throw e
        }
    }

private const val TAGS_NAME_CONSTRAINT = "tags_name_unique"
private const val TAGS_SORT_KEY_CONSTRAINT = "tags_sort_key_unique"
