import com.github.jengelman.gradle.plugins.shadow.tasks.ShadowJar
import org.jetbrains.exposed.v1.plugin.core.migration.VersionFormat

plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(ktorLibs.plugins.ktor)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.exposed)
    alias(libs.plugins.ktlint)
    alias(libs.plugins.detekt)
}

group = "net.axcira"
version = "1.0.0-SNAPSHOT"

application {
    mainClass = "net.axcira.MainKt"
    applicationDefaultJvmArgs = listOf("-Dio.ktor.development=true")
}

kotlin {
    jvmToolchain(25)
    compilerOptions {
        allWarningsAsErrors.set(true)
    }
}

// OpenAPI file export needs TestApplication; keep test-host off the production classpath.
val codegen =
    sourceSets.create("codegen") {
        compileClasspath += sourceSets.main.get().output
        runtimeClasspath += sourceSets.main.get().output
    }
configurations[codegen.implementationConfigurationName].extendsFrom(configurations.implementation.get())
configurations[codegen.runtimeOnlyConfigurationName].extendsFrom(configurations.runtimeOnly.get())

ktlint {
    version.set(libs.versions.ktlintEngine.get())
}

detekt {
    buildUponDefaultConfig.set(true)
    config.setFrom(files("config/detekt/detekt.yml"))
    parallel.set(true)
}

// Light `detekt` is wired to `check` by default. Use compilation tasks so
// type-resolution rules run for main, test, and the custom codegen source set.
tasks.named("check") {
    dependsOn("detektMain", "detektTest", "detektCodegen")
    setDependsOn(
        dependsOn.filterNot { dependency ->
            dependency is TaskProvider<*> && dependency.name == "detekt"
        },
    )
}

dependencies {
    implementation(ktorLibs.serialization.kotlinx.json)
    implementation(ktorLibs.server.auth)
    implementation(ktorLibs.server.callLogging)
    implementation(ktorLibs.server.cio)
    implementation(ktorLibs.server.config.yaml)
    implementation(ktorLibs.server.contentNegotiation)
    implementation(ktorLibs.server.core)
    implementation(ktorLibs.server.di)
    implementation(ktorLibs.server.openapi)
    implementation(ktorLibs.server.routingOpenapi)
    implementation(ktorLibs.server.sessions)
    implementation(ktorLibs.server.statusPages)
    implementation(ktorLibs.server.requestValidation)
    implementation(ktorLibs.server.swagger)
    implementation(ktorLibs.server.htmlBuilder)
    implementation(libs.exposed.core)
    implementation(libs.exposed.jdbc)
    implementation(libs.exposed.dao)
    implementation(libs.exposed.json)
    implementation(libs.exposed.java.time)
    implementation(libs.postgresql)
    implementation(libs.logback.classic)
    implementation(libs.hikaricp)
    implementation("org.jetbrains.kotlinx:kotlinx-html:0.12.0")
    implementation(libs.argon2.jvm)
    implementation(libs.flyway.core)
    implementation(libs.flyway.database.postgresql)
    implementation(ktorLibs.client.core)
    implementation(ktorLibs.client.cio)

    "codegenImplementation"(ktorLibs.server.testHost)

    testImplementation(kotlin("test"))
    testImplementation(ktorLibs.server.testHost)
    testImplementation(libs.h2)
    testImplementation(ktorLibs.client.contentNegotiation)
    testImplementation(ktorLibs.client.serialization)
    testImplementation(libs.testcontainers.postgresql)
}

ktor {
    openApi {
        enabled = true
        codeInferenceEnabled = true
    }
}

tasks.register<JavaExec>("generateOpenApiJson") {
    description = "Generate OpenAPI Specification."
    dependsOn(codegen.classesTaskName)
    classpath = codegen.runtimeClasspath
    mainClass.set("net.axcira.GenerateOpenApiKt")
    systemProperty("io.ktor.development", "true")
    environment("SKIP_BOOTSTRAP", "true")
    environment("SKIP_DATABASE", "true")

    // JavaExec is not cacheable by default, and its environment map is @Internal.
    // These inputs are what the spec actually depends on.
    inputs
        .files(sourceSets.main.get().allSource)
        .withPropertyName("mainSources")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs
        .files(codegen.allSource)
        .withPropertyName("codegenSources")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs
        .files(classpath)
        .withPropertyName("runtimeClasspath")
        .withNormalizer(ClasspathNormalizer::class)
    inputs.property("mainClassName", "net.axcira.GenerateOpenApiKt")
    inputs.property("skipBootstrap", "true")
    inputs.property("skipDatabase", "true")
    outputs
        .file(layout.projectDirectory.file("generated/openapi.json"))
        .withPropertyName("openApiSpec")
    outputs.cacheIf { true }
}

tasks.register<Exec>("generateClient") {
    description = "Generate frontend client code from OpenAPI specification using Orval."
    dependsOn("generateOpenApiJson")

    workingDir = file("../frontend")
    commandLine("bun", "run", "orval:gen")
}

tasks.test {
    useJUnitPlatform()
    systemProperty("io.ktor.development", "true")
    environment("SKIP_BOOTSTRAP", "true")
    environment("SKIP_DATABASE", "true")
    // Fast Argon2 for tests only (production defaults remain 16 / 65536 KiB / 1).
    environment("ARGON2_ITERATIONS", "1")
    environment("ARGON2_MEMORY_KIB", "1024")
    environment("ARGON2_PARALLELISM", "1")
    environment("SKIP_LOGIN_MIN_WAIT", "true")
}

exposed {
    migrations {
        tablesPackage.set("net.axcira.db")
        testContainersImageName.set("postgres:18.4")
        fileVersionFormat.set(VersionFormat.MAJOR_ONLY)
    }
}

tasks.named<ShadowJar>("shadowJar") {
    duplicatesStrategy = DuplicatesStrategy.INCLUDE
    mergeServiceFiles()
    exclude("logback.xml")
}

normalization {
    runtimeClasspath {
        ignore("build-info.properties")
    }
}

val buildInfoOutputDir = layout.buildDirectory.dir("generated/build-info")

sourceSets.main {
    resources.srcDir(buildInfoOutputDir)
}

tasks.register<Exec>("generateBuildInfo") {
    description = "Write build-info.properties (commit SHA and build time) into generated resources."
    group = "build"

    val script = layout.projectDirectory.file("scripts/write-build-info.sh")
    inputs.file(script).withPathSensitivity(PathSensitivity.RELATIVE)
    outputs.dir(buildInfoOutputDir)
    outputs.upToDateWhen { false }

    workingDir = layout.projectDirectory.asFile
    commandLine("bash", script.asFile.absolutePath)
    isIgnoreExitValue = false
}

tasks.named("processResources") {
    dependsOn("generateBuildInfo")
}

val dockerImageContext = layout.buildDirectory.dir("docker-image")

tasks.register<Sync>("prepareDockerImageContext") {
    description =
        "Lay out runtime dependency jars and the application jar for the artifact-only Docker image."
    group = "distribution"
    dependsOn(tasks.jar)

    val appJar = tasks.jar.flatMap { it.archiveFile }

    into(dockerImageContext)

    from({
        configurations.runtimeClasspath
            .get()
            .filter { file -> file.absolutePath != appJar.get().asFile.absolutePath }
    }) {
        into("lib")
    }

    from(appJar) {
        rename { "app.jar" }
    }

    outputs.dir(dockerImageContext)
}
